import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRunReporter } from '../../static/survival/results.js';

const account = { id: 'account-a', display_name: 'Lucas' };
const result = { round: 1, points: 660, kills: 1, duration_seconds: 45 };
const response = value => ({ ok: true, async json() { return value; } });

// Only the DOM and transport boundaries are replaced. The reporter itself is
// the browser's real module, including its initial identity and retry behavior.
function reporter(t, transport) {
  const originalDocument = globalThis.document;
  const originalFetch = globalThis.fetch;
  const listeners = new Set();
  let text = '';
  let retry;
  const notice = {
    get textContent() { return text; },
    set textContent(value) {
      text = value;
      for (const listener of [...listeners]) listener(value);
    },
  };
  const elements = {
    '.run-account': { hidden: true },
    '#run-save-status': notice,
    '#retry-save': { hidden: true, addEventListener(event, callback) {
      assert.equal(event, 'click');
      retry = callback;
    } },
    '#run-account-link': { href: '', textContent: '' },
  };
  globalThis.document = { querySelector: selector => elements[selector] };
  globalThis.fetch = transport;
  t.after(() => {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
    globalThis.fetch = originalFetch;
  });
  const instance = createRunReporter();
  return {
    instance, elements, retry: () => retry(),
    status: () => text,
    waitForStatus(predicate) {
      if (predicate(text)) return Promise.resolve(text);
      return new Promise(resolve => {
        const listener = value => {
          if (!predicate(value)) return;
          listeners.delete(listener);
          resolve(value);
        };
        listeners.add(listener);
      });
    },
  };
}

const finished = value => /Result saved|Guest run complete|login changed|run started|has not been saved/.test(value);

test('an unknown starting identity cannot assign a completed run to a later login', { timeout: 3000 }, async t => {
  const posts = [];
  let sessionRequests = 0;
  const ui = reporter(t, async (path, options) => {
    if (path === '/api/session') {
      sessionRequests += 1;
      if (sessionRequests === 1) throw new Error('Connection unavailable at start');
      return response({ user: account, csrf_token: 'csrf' });
    }
    posts.push(JSON.parse(options.body));
    return response({ result });
  });
  await ui.waitForStatus(value => value.includes('could not be checked'));
  ui.instance.showMenu(true, result);
  await ui.waitForStatus(finished);
  assert.deepEqual(posts, []);
  assert.equal(ui.status(), 'Your account could not be verified when this run started. Log in before starting a new run.');
});

test('a guest run stays unsaved after the browser logs in later', { timeout: 3000 }, async t => {
  const posts = [];
  let sessionRequests = 0;
  const ui = reporter(t, async (path, options) => {
    if (path === '/api/session') {
      sessionRequests += 1;
      return response({ user: sessionRequests === 1 ? null : account, csrf_token: 'csrf' });
    }
    posts.push(JSON.parse(options.body));
    return response({ result });
  });
  await ui.waitForStatus(value => value.startsWith('Playing as a guest'));
  ui.instance.showMenu(true, result);
  await ui.waitForStatus(finished);
  assert.deepEqual(posts, []);
  assert.equal(ui.status(), 'Guest run complete. Log in before your next run to save results.');
});

test('changing the signed-in account never transfers the first player’s run', { timeout: 3000 }, async t => {
  const posts = [];
  let sessionRequests = 0;
  const ui = reporter(t, async (path, options) => {
    if (path === '/api/session') {
      sessionRequests += 1;
      return response({ user: sessionRequests === 1 ? account : { ...account, id: 'account-b' }, csrf_token: 'csrf' });
    }
    posts.push(JSON.parse(options.body));
    return response({ result });
  });
  await ui.waitForStatus(value => value.startsWith('Playing as Lucas'));
  ui.instance.showMenu(true, result);
  await ui.waitForStatus(finished);
  assert.deepEqual(posts, []);
  assert.equal(ui.status(), 'Your login changed during this run. Log in before starting a new run.');
});

test('a lost save response retries the same completed run identifier and values', { timeout: 3000 }, async t => {
  const posts = [];
  const ui = reporter(t, async (path, options) => {
    if (path === '/api/session') return response({ user: account, csrf_token: 'csrf' });
    assert.equal(path, '/api/results');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers['X-CSRF-Token'], 'csrf');
    posts.push(JSON.parse(options.body));
    if (posts.length === 1) throw new Error('The server saved the run, but its response was lost');
    return response({ result: posts[0] });
  });
  await ui.waitForStatus(value => value.startsWith('Playing as Lucas'));
  ui.instance.showMenu(true, result);
  await ui.waitForStatus(value => value.includes('has not been saved'));
  assert.equal(ui.elements['#retry-save'].hidden, false);
  await ui.retry();
  assert.equal(ui.status(), 'Result saved to your private dashboard.');
  assert.equal(posts.length, 2);
  assert.deepEqual(posts[1], posts[0]);
  assert.match(posts[0].run_id, /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/);
  assert.deepEqual({ ...posts[0], run_id: undefined }, { run_id: undefined, ...result });
  ui.instance.showMenu(true, { ...result, points: 9999 });
  assert.equal(posts.length, 2);
});
