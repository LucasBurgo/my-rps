// Local preview of the packaged Worker. Production uses Cloudflare D1.
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { Readable } from 'node:stream';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
mkdirSync(join(root, 'instance'), { recursive: true });
const sqlite = new DatabaseSync(join(root, 'instance', 'host-preview.sqlite3'));
sqlite.exec('PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS preview_migrations(name TEXT PRIMARY KEY)');
for (const name of readdirSync(join(root, 'hosting', 'drizzle')).sort()) {
  if (sqlite.prepare('SELECT name FROM preview_migrations WHERE name=?').get(name)) continue;
  sqlite.exec('BEGIN');
  try {
    sqlite.exec(readFileSync(join(root, 'hosting', 'drizzle', name), 'utf8'));
    sqlite.prepare('INSERT INTO preview_migrations(name) VALUES(?)').run(name);
    sqlite.exec('COMMIT');
  } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
}
const db = {
  prepare(sql) {
    const statement = sqlite.prepare(sql);
    function bound(values) {
      return {
        bind(...next) { return bound(next); },
        async first() { return statement.get(...values) ?? null; },
        async all() { return { results: statement.all(...values) }; },
        runSync() { const result = statement.run(...values); return { meta: { changes: Number(result.changes) } }; },
        async run() { return this.runSync(); },
      };
    }
    return bound([]);
  },
  async batch(statements) {
    sqlite.exec('BEGIN');
    try { const values = statements.map(statement => statement.runSync()); sqlite.exec('COMMIT'); return values; }
    catch (error) { sqlite.exec('ROLLBACK'); throw error; }
  },
};
const source = readFileSync(join(root, 'dist', 'server', 'index.js'), 'utf8');
const { default: worker } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const port = Number(process.env.PORT ?? 5173);
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('PORT must be 0–65535.');
const server = createServer(async (incoming, outgoing) => {
  try {
    const url = `http://127.0.0.1:${server.address().port}${incoming.url}`;
    const request = new Request(url, { method: incoming.method, headers: incoming.headers,
      ...(!['GET', 'HEAD'].includes(incoming.method) ? { body: Readable.toWeb(incoming), duplex: 'half' } : {}),
    });
    const response = await worker.fetch(request, { DB: db });
    outgoing.statusCode = response.status;
    for (const [name, value] of response.headers) if (name !== 'set-cookie') outgoing.setHeader(name, value);
    if (response.headers.getSetCookie().length) outgoing.setHeader('Set-Cookie', response.headers.getSetCookie());
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error('Preview request failed:', error.name);
    outgoing.writeHead(500, { 'Content-Type': 'text/plain' }); outgoing.end('Preview request failed.');
  }
});
server.listen(port, '127.0.0.1', () => console.log(`Local: http://127.0.0.1:${server.address().port}`));
function stop() { server.close(() => { sqlite.close(); process.exit(0); }); }
process.on('SIGINT', stop); process.on('SIGTERM', stop);
