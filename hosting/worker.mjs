import { accountRequest, sessionFor } from './accounts.mjs';
import { assets, release } from 'last-post-assets';

function finish(response) {
  const secured = new Response(response.body, response);
  secured.headers.set('X-Content-Type-Options', 'nosniff');
  secured.headers.set('X-Frame-Options', 'DENY');
  secured.headers.set('Referrer-Policy', 'same-origin');
  secured.headers.set('Content-Security-Policy', "frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  return secured;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    let path = url.pathname;
    if (path !== '/') path = path.replace(/\/$/, '');
    if (path.startsWith('/api/')) return finish(await accountRequest(new Request(new URL(path, url), request), env));
    if (!['GET', 'HEAD'].includes(request.method)) return finish(new Response('Method not allowed', { status: 405 }));
    if (path === '/survival') return finish(new Response(null, { status: 302, headers: { Location: '/' } }));
    if (['/dashboard', '/account'].includes(path)) {
      try {
        if (!env.DB) throw new Error('Account database unavailable');
        if (!await sessionFor(request, env.DB)) {
          return finish(new Response(null, { status: 302, headers: { Location: '/login', 'Cache-Control': 'no-store', Vary: 'Cookie' } }));
        }
      } catch (error) {
        console.error('Private page storage request failed:', error.name);
        return finish(new Response('Accounts are temporarily unavailable. Please try again, or play as a guest from the start page.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Cookie' },
        }));
      }
    }
    if (path === '/release.json') return finish(new Response(JSON.stringify(release), {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    }));
    const asset = assets[path];
    if (!asset) return finish(new Response('Page not found', { status: 404 }));
    const headers = {
      'Content-Type': asset.type,
      'Cache-Control': path.startsWith('/static/') ? 'public, max-age=0, must-revalidate' : 'no-store',
    };
    if (!path.startsWith('/static/')) headers.Vary = 'Cookie';
    return finish(new Response(request.method === 'HEAD' ? null : asset.body, { headers }));
  },
};
