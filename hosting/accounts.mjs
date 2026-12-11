// The hosted adapter follows the same HTTP contract as accounts.py.
// Passwords and session tokens never enter the public assets or result records.
import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 as sha256Hash } from '@noble/hashes/sha2.js';

const encoder = new TextEncoder();
const SESSION_SECONDS = 7 * 24 * 60 * 60;
const ITERATIONS = 600_000;
const BODY_LIMIT = 16_384;
const hex = bytes => Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
const unhex = value => Uint8Array.from(value.match(/../g) ?? [], part => Number.parseInt(part, 16));
const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const now = () => Math.floor(Date.now() / 1000);

export function equal(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  let difference = left.length ^ right.length;
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    difference |= (left.charCodeAt(i) || 0) ^ (right.charCodeAt(i) || 0);
  }
  return difference === 0;
}

async function digest(value) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))));
}

export async function passwordHash(password, salt = hex(crypto.getRandomValues(new Uint8Array(16))), forcePortable = false) {
  let derived;
  try {
    if (forcePortable) throw new DOMException('Use portable implementation', 'NotSupportedError');
    const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
    derived = new Uint8Array(await crypto.subtle.deriveBits({
      name: 'PBKDF2', hash: 'SHA-256', salt: unhex(salt), iterations: ITERATIONS,
    }, key, 256));
  } catch (error) {
    // Workers caps native PBKDF2 iterations on some plans. Keep the standard
    // 600,000-iteration format with the maintained implementation, never lower it.
    if (error.name !== 'NotSupportedError') throw error;
    derived = await pbkdf2Async(sha256Hash, encoder.encode(password), unhex(salt), {
      c: ITERATIONS, dkLen: 32, asyncTick: 25,
    });
  }
  return `pbkdf2_sha256$${ITERATIONS}$${salt}$${hex(derived)}`;
}

async function passwordMatches(password, stored) {
  const parts = stored?.split('$');
  if (parts?.length !== 4 || parts[0] !== 'pbkdf2_sha256' || parts[1] !== String(ITERATIONS)
      || !/^[a-f0-9]{32}$/.test(parts[2]) || !/^[a-f0-9]{64}$/.test(parts[3])) return false;
  return equal(await passwordHash(password, parts[2]), stored);
}

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function cookieValue(request, name) {
  const item = (request.headers.get('cookie') ?? '').split(';').map(part => part.trim())
    .find(part => part.startsWith(`${name}=`));
  return item?.slice(name.length + 1) ?? '';
}

function cookie(request, name, value, maxAge = SESSION_SECONDS) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`;
}

export function json(value, status = 200, cookies = []) {
  const headers = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Cookie' });
  if (status === 429) headers.set('Retry-After', '900');
  for (const item of cookies) headers.append('Set-Cookie', item);
  return new Response(JSON.stringify(value), { status, headers });
}

const publicUser = user => user ? { id: user.id, email: user.email, display_name: user.display_name } : null;

export async function sessionFor(request, db) {
  const token = cookieValue(request, 'lp_session');
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  return db.prepare(`SELECT users.*, sessions.token_hash, sessions.csrf_hash
    FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ?`).bind(await digest(token), now()).first();
}

async function sessionReply(request, db, user, status = 200, previousHash = null) {
  const token = randomToken();
  const csrf = randomToken();
  const statements = previousHash === null ? [
    db.prepare(`DELETE FROM sessions WHERE token_hash=? AND EXISTS
      (SELECT 1 FROM users WHERE id=? AND password_hash=?)`)
      .bind(await digest(cookieValue(request, 'lp_session')), user.id, user.password_hash),
  ] : [
    db.prepare('UPDATE users SET password_hash=? WHERE id=? AND password_hash=?')
      .bind(user.password_hash, user.id, previousHash),
    db.prepare(`DELETE FROM sessions WHERE user_id=? AND EXISTS
      (SELECT 1 FROM users WHERE id=? AND password_hash=?)`)
      .bind(user.id, user.id, user.password_hash),
  ];
  statements.push(db.prepare(`INSERT INTO sessions(token_hash,user_id,csrf_hash,expires_at)
    SELECT ?,id,?,? FROM users WHERE id=? AND password_hash=?`)
    .bind(await digest(token), await digest(csrf), now() + SESSION_SECONDS, user.id, user.password_hash));
  const outcomes = await db.batch(statements);
  if (outcomes.at(-1).meta.changes !== 1 || (previousHash !== null && outcomes[0].meta.changes !== 1)) {
    throw new ApiError(401, previousHash === null ? 'Email or password is incorrect.' : 'Current password is incorrect.');
  }
  return json({ user: publicUser(user), csrf_token: csrf }, status, [
    cookie(request, 'lp_session', token), cookie(request, 'lp_csrf', csrf),
  ]);
}

async function csrfCheck(request, user) {
  const origin = request.headers.get('origin');
  if ((origin && origin !== new URL(request.url).origin)
      || request.headers.get('sec-fetch-site') === 'cross-site') throw new ApiError(403, 'Please reload this page and try again.');
  const csrf = cookieValue(request, 'lp_csrf');
  if (!/^[a-f0-9]{64}$/.test(csrf) || !equal(csrf, request.headers.get('x-csrf-token'))
      || (user && !equal(await digest(csrf), user.csrf_hash))) throw new ApiError(403, 'Please reload this page and try again.');
}

async function bodyFor(request) {
  const mediaType = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (!/^application\/(?:[\w.+-]+\+)?json$/.test(mediaType)) throw new ApiError(400, 'Send a JSON request.');
  if (Number(request.headers.get('content-length')) > BODY_LIMIT) throw new ApiError(413, 'Request is too large.');
  // Bound streamed requests too; Content-Length is not trusted as a size check.
  const reader = request.body?.getReader();
  const chunks = [];
  let size = 0;
  if (reader) {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > BODY_LIMIT) { await reader.cancel(); throw new ApiError(413, 'Request is too large.'); }
      chunks.push(value);
    }
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  let body;
  try { body = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new ApiError(400, 'Enter valid account details.'); }
  if (!body || Array.isArray(body) || typeof body !== 'object') throw new ApiError(400, 'Enter valid account details.');
  return body;
}

function fields(body, names) {
  if (Object.keys(body).length !== names.length || names.some(name => !Object.hasOwn(body, name))) throw new ApiError(400, 'Check the required fields.');
}

function emailFor(value) {
  if (typeof value !== 'string') throw new ApiError(400, 'Enter a valid email address.');
  const email = value.trim().toLowerCase();
  if (Array.from(email).length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      || /[\p{Cc}\p{Cs}]/u.test(email)) throw new ApiError(400, 'Enter a valid email address.');
  return email;
}

function displayName(value) {
  if (typeof value !== 'string') throw new ApiError(400, 'Use a display name with 2–32 characters.');
  const name = value.trim();
  if (Array.from(name).length < 2 || Array.from(name).length > 32 || /[\p{Cc}\p{Cs}]/u.test(name)) throw new ApiError(400, 'Use a display name with 2–32 characters.');
  return name;
}

function passwordFor(value) {
  if (typeof value !== 'string' || Array.from(value).length < 12 || Array.from(value).length > 128
      || /\p{Cs}/u.test(value)) throw new ApiError(400, 'Use a password with 12–128 characters.');
  return value;
}

async function limit(request, db, kind) {
  const key = `${kind}:${await digest(request.headers.get('CF-Connecting-IP') ?? 'local')}`;
  const at = now();
  await db.batch([
    db.prepare('DELETE FROM rate_limits WHERE window_start <= ?').bind(at - 900),
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(at),
  ]);
  const row = await db.prepare(`INSERT INTO rate_limits(key,window_start,attempts) VALUES(?,?,1)
    ON CONFLICT(key) DO UPDATE SET
      attempts = CASE WHEN window_start <= ? THEN 1 ELSE attempts + 1 END,
      window_start = CASE WHEN window_start <= ? THEN ? ELSE window_start END
    RETURNING attempts`).bind(key, at, at - 900, at - 900, at).first();
  if (row.attempts > 10) throw new ApiError(429, 'Too many attempts. Please try again in 15 minutes.');
}

function requireUser(user) {
  if (!user) throw new ApiError(401, 'Please log in to continue.');
}

export function validateResult(body) {
  fields(body, ['run_id', 'round', 'points', 'kills', 'duration_seconds']);
  if (typeof body.run_id !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(body.run_id)) throw new ApiError(400, 'Invalid run identifier.');
  for (const [name, minimum, maximum] of [
    ['round', 1, 10000], ['points', 0, 1000000000], ['kills', 0, 10000000], ['duration_seconds', 0, 604800],
  ]) {
    if (!Number.isSafeInteger(body[name]) || body[name] < minimum || body[name] > maximum) throw new ApiError(400, 'Invalid game result.');
  }
  return { ...body, run_id: body.run_id.toLowerCase() };
}

export async function accountRequest(request, env) {
  const path = new URL(request.url).pathname;
  if (!path.startsWith('/api/')) return null;
  try {
    const db = env.DB;
    if (!db) throw new ApiError(503, 'Accounts are temporarily unavailable. You can still play as a guest.');
    const user = await sessionFor(request, db);
    if (request.method === 'GET' && path === '/api/session') {
      let csrf = cookieValue(request, 'lp_csrf');
      if (!/^[a-f0-9]{64}$/.test(csrf) || (user && !equal(await digest(csrf), user.csrf_hash))) {
        csrf = randomToken();
        if (user) await db.prepare('UPDATE sessions SET csrf_hash=? WHERE token_hash=?').bind(await digest(csrf), user.token_hash).run();
      }
      return json({ user: publicUser(user), csrf_token: csrf }, 200, [cookie(request, 'lp_csrf', csrf)]);
    }
    if (request.method === 'GET' && path === '/api/results') {
      requireUser(user);
      const { results } = await db.prepare(`SELECT id,run_id,round,points,kills,duration_seconds,created_at
        FROM results WHERE user_id=? ORDER BY created_at DESC,rowid DESC LIMIT 100`).bind(user.id).all();
      const summary = await db.prepare(`SELECT COUNT(*) AS runs,COALESCE(MAX(round),0) AS best_round,
        COALESCE(MAX(points),0) AS best_points FROM results WHERE user_id=?`).bind(user.id).first();
      return json({ results, summary });
    }
    const actions = ['/api/signup', '/api/login', '/api/logout', '/api/profile', '/api/password', '/api/results'];
    if (!actions.includes(path)) throw new ApiError(404, 'Page not found.');
    if (request.method !== 'POST') throw new ApiError(405, 'Use POST for this action.');
    await csrfCheck(request, user);
    if (['/api/profile', '/api/password', '/api/results'].includes(path)) requireUser(user);
    if (['/api/signup', '/api/login', '/api/password'].includes(path)) await limit(request, db, path.slice(5));
    let body;
    try {
      body = await bodyFor(request);
    } catch (error) {
      if (path === '/api/login' && error instanceof ApiError && error.status === 400) {
        throw new ApiError(401, 'Email or password is incorrect.');
      }
      throw error;
    }
    if (path === '/api/signup') {
      fields(body, ['email', 'display_name', 'password']);
      const email = emailFor(body.email);
      const name = displayName(body.display_name);
      const password = passwordFor(body.password);
      const existing = await db.prepare('SELECT id FROM users WHERE email=?').bind(email).first();
      if (existing) throw new ApiError(409, 'An account with that email already exists.');
      const fresh = { id: crypto.randomUUID(), email, display_name: name, password_hash: await passwordHash(password) };
      try {
        await db.prepare('INSERT INTO users(id,email,display_name,password_hash,created_at) VALUES(?,?,?,?,?)')
          .bind(fresh.id, email, name, fresh.password_hash, now()).run();
      } catch (error) {
        if (/UNIQUE constraint failed/.test(error.message)) throw new ApiError(409, 'An account with that email already exists.');
        throw error;
      }
      return await sessionReply(request, db, fresh, 201);
    }
    if (path === '/api/login') {
      let email, password;
      try {
        fields(body, ['email', 'password']);
        password = passwordFor(body.password);
      } catch (error) {
        if (error instanceof ApiError) throw new ApiError(401, 'Email or password is incorrect.');
        throw error;
      }
      try { email = emailFor(body.email); } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        email = '';
      }
      const found = await db.prepare('SELECT * FROM users WHERE email=?').bind(email).first();
      const candidate = found?.password_hash ?? `pbkdf2_sha256$${ITERATIONS}$${'00'.repeat(16)}$${'00'.repeat(32)}`;
      const valid = await passwordMatches(password, candidate);
      if (!found || !valid) throw new ApiError(401, 'Email or password is incorrect.');
      return await sessionReply(request, db, found);
    }
    if (path === '/api/logout') {
      fields(body, []);
      if (user) await db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(user.token_hash).run();
      const csrf = randomToken();
      return json({ user: null, csrf_token: csrf }, 200, [cookie(request, 'lp_session', '', 0), cookie(request, 'lp_csrf', csrf)]);
    }
    requireUser(user);
    if (path === '/api/profile') {
      fields(body, ['display_name']);
      const name = displayName(body.display_name);
      await db.prepare('UPDATE users SET display_name=? WHERE id=?').bind(name, user.id).run();
      return json({ user: { ...publicUser(user), display_name: name }, csrf_token: cookieValue(request, 'lp_csrf') });
    }
    if (path === '/api/password') {
      fields(body, ['current_password', 'new_password']);
      const current = passwordFor(body.current_password);
      const replacement = passwordFor(body.new_password);
      if (!await passwordMatches(current, user.password_hash)) throw new ApiError(401, 'Current password is incorrect.');
      const hash = await passwordHash(replacement);
      return await sessionReply(request, db, { ...user, password_hash: hash }, 200, user.password_hash);
    }
    const result = validateResult(body);
    const id = crypto.randomUUID();
    const inserted = await db.prepare(`INSERT INTO results(id,user_id,run_id,round,points,kills,duration_seconds,created_at)
      VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(user_id,run_id) DO NOTHING`)
      .bind(id, user.id, result.run_id, result.round, result.points, result.kills, result.duration_seconds, now()).run();
    const saved = await db.prepare(`SELECT id,run_id,round,points,kills,duration_seconds,created_at FROM results
      WHERE user_id=? AND run_id=?`).bind(user.id, result.run_id).first();
    return json({ result: saved }, inserted.meta.changes ? 201 : 200);
  } catch (error) {
    if (error instanceof ApiError) return json({ error: error.message }, error.status);
    // Do not log request bodies, email addresses, passwords, or session tokens.
    console.error('Account storage request failed:', error.name);
    return json({ error: 'Accounts are temporarily unavailable. Please try again.' }, 503);
  }
}
