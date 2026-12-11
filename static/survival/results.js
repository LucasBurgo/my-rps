// The server owns the account and saved history; this module reports one actual run.
export function createRunReporter() {
  const region = document.querySelector('.run-account');
  const notice = document.querySelector('#run-save-status');
  const retry = document.querySelector('#retry-save');
  const link = document.querySelector('#run-account-link');
  const runId = crypto.randomUUID();
  let initialUser;
  let csrfToken;
  let payload;
  let saving = false;
  let saved = false;

  function show(message, authenticated = false) {
    notice.textContent = message;
    link.href = authenticated ? '/dashboard' : '/login';
    link.textContent = authenticated ? 'View your dashboard' : 'Log in to save future runs';
  }

  async function session() {
    const response = await fetch('/api/session', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error('Your account is unavailable.');
    const data = await response.json();
    csrfToken = data.csrf_token;
    return data.user;
  }

  // Fetch once in the background; gameplay never waits for the account server.
  const initialSession = session().then((user) => {
    initialUser = user;
    if (!payload) show(user ? `Playing as ${user.display_name}. Completed runs save automatically.`
      : 'Playing as a guest. Guest runs are not saved.', Boolean(user));
  }).catch(() => {
    if (!payload) show('Your account could not be checked. The game is still ready to play.');
  });

  async function save() {
    if (!payload || saving || saved) return;
    saving = true;
    retry.hidden = true;
    show('Saving your result…', Boolean(initialUser));
    try {
      await initialSession;
      if (initialUser === undefined) {
        show('Your account could not be verified when this run started. Log in before starting a new run.');
        return;
      }
      const user = await session();
      if (initialUser === null) {
        show('Guest run complete. Log in before your next run to save results.');
        return;
      }
      if (!user || initialUser && user.id !== initialUser.id) {
        show('Your login changed during this run. Log in before starting a new run.');
        return;
      }
      const response = await fetch('/api/results', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Your result could not be saved.');
      saved = true;
      show('Result saved to your private dashboard.', true);
    } catch {
      show('Your result has not been saved. Check your connection and try again.', Boolean(initialUser));
      retry.hidden = false;
    } finally {
      saving = false;
    }
  }

  retry.addEventListener('click', save);
  return Object.freeze({
    showMenu(ended, result) {
      region.hidden = false;
      if (ended && !payload) {
        payload = Object.freeze({ run_id: runId, ...result });
        save();
      }
    },
    hideMenu() { region.hidden = true; },
  });
}
