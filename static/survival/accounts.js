const page = document.body.dataset.page;
const main = document.querySelector('#account-main');
const pageStatus = document.querySelector('#page-status');
const retryButton = document.querySelector('#retry-account');
let csrfToken;

function status(element, message, error = false) {
  element.textContent = message;
  element.classList.toggle('error', error);
}

async function request(path, data) {
  const options = { credentials: 'same-origin', headers: { Accept: 'application/json' } };
  if (data !== undefined) {
    options.method = 'POST';
    options.headers['Content-Type'] = 'application/json';
    options.headers['X-CSRF-Token'] = csrfToken;
    options.body = JSON.stringify(data);
  }
  let response;
  let payload;
  try {
    response = await fetch(path, options);
    payload = await response.json();
  } catch {
    throw new Error('Cannot reach your account right now. Please try again.');
  }
  if (!response.ok) throw new Error(payload.error || 'The request could not be completed.');
  if (payload.csrf_token) csrfToken = payload.csrf_token;
  return payload;
}

function displayUser(user) {
  document.querySelector('#logout').hidden = !user;
  for (const link of document.querySelectorAll('[data-signed-in]')) link.hidden = !user;
  if (!user) return;
  document.querySelector('#welcome-name').textContent = `Welcome back, ${user.display_name}.`;
  document.querySelector('#account-email').textContent = user.email;
  document.querySelector('#profile-name').value = user.display_name;
}

function duration(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

async function loadResults() {
  const { results, summary } = await request('/api/results');
  document.querySelector('#runs-saved').textContent = summary.runs.toLocaleString();
  document.querySelector('#best-round').textContent = summary.runs ? summary.best_round.toLocaleString() : '—';
  document.querySelector('#best-points').textContent = summary.runs ? summary.best_points.toLocaleString() : '—';
  const body = document.querySelector('#results-body');
  body.replaceChildren();
  for (const result of results) {
    const row = document.createElement('tr');
    const date = new Date(typeof result.created_at === 'number' ? result.created_at * 1000 : result.created_at);
    const values = [Number.isNaN(date.getTime()) ? 'Saved run' : date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }),
      result.round.toLocaleString(), result.points.toLocaleString(), result.kills.toLocaleString(), duration(result.duration_seconds)];
    for (const value of values) {
      const cell = document.createElement('td');
      cell.textContent = value;
      row.append(cell);
    }
    body.append(row);
  }
  document.querySelector('#empty-results').hidden = results.length > 0;
  document.querySelector('#results-table-wrap').hidden = results.length === 0;
  document.querySelector('#history-note').hidden = summary.runs <= 100;
}

async function loadPage() {
  retryButton.hidden = true;
  main.setAttribute('aria-busy', 'true');
  status(pageStatus, 'Loading your account…');
  try {
    const { user } = await request('/api/session');
    displayUser(user);
    if (user && ['signup', 'login'].includes(page)) {
      window.location.replace('/dashboard');
      return;
    }
    if (!user && ['account', 'dashboard'].includes(page)) {
      window.location.replace('/login');
      return;
    }
    const panel = document.querySelector(`#${page}-panel`);
    if (!panel) throw new Error('This account page could not be found.');
    panel.hidden = false;
    if (page === 'dashboard') await loadResults();
    status(pageStatus, '');
  } catch (error) {
    status(pageStatus, error.message, true);
    retryButton.hidden = false;
  } finally {
    main.setAttribute('aria-busy', 'false');
  }
}

function handleForm(id, action) {
  const form = document.querySelector(`#${id}-form`);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    const notice = document.querySelector(`#${id}-status`);
    button.disabled = true;
    form.setAttribute('aria-busy', 'true');
    status(notice, 'Saving…');
    try {
      await action(form, notice);
    } catch (error) {
      status(notice, error.message, true);
    } finally {
      button.disabled = false;
      form.setAttribute('aria-busy', 'false');
    }
  });
}

handleForm('signup', async (form) => {
  const password = form.elements.password.value;
  if (password !== document.querySelector('#signup-confirm').value) throw new Error('The passwords do not match.');
  await request('/api/signup', { email: form.elements.email.value.trim(), display_name: form.elements.display_name.value.trim(), password });
  window.location.assign('/dashboard');
});

handleForm('login', async (form) => {
  await request('/api/login', { email: form.elements.email.value.trim(), password: form.elements.password.value });
  window.location.assign('/dashboard');
});

handleForm('profile', async (form, notice) => {
  const { user } = await request('/api/profile', { display_name: form.elements.display_name.value.trim() });
  displayUser(user);
  status(notice, 'Display name saved.');
});

handleForm('password', async (form, notice) => {
  const newPassword = form.elements.new_password.value;
  if (newPassword !== document.querySelector('#confirm-password').value) throw new Error('The new passwords do not match.');
  const { user } = await request('/api/password', { current_password: form.elements.current_password.value, new_password: newPassword });
  displayUser(user);
  form.reset();
  status(notice, 'Password changed. Other devices have been logged out.');
});

document.querySelector('#logout').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await request('/api/logout', {});
    window.location.assign('/login');
  } catch (error) {
    status(pageStatus, error.message, true);
    button.disabled = false;
  }
});

retryButton.addEventListener('click', loadPage);
loadPage();
