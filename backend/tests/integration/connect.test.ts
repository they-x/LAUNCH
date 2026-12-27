import { describe, expect, it } from 'vitest';

/**
 * Signs in through a stand-in for CONNECT. (fake-connect.mjs). The panel needs PANEL_URL set to PACKPANEL_TEST_PANEL,
 * CONNECT_URL set to PACKPANEL_TEST_CONNECT and CONNECT_CHECK_SECONDS=2.
 */
const base = process.env.PACKPANEL_TEST_URL;
const connect = process.env.PACKPANEL_TEST_CONNECT;
const host = process.env.PACKPANEL_TEST_PANEL ? new URL(process.env.PACKPANEL_TEST_PANEL).host : '';
const { request } = await import('node:http');

/** fetch cannot set the Host header, which decides where the sign-in starts. */
const get = (path: string, cookie = '', headers: Record<string, string> = {}, method = 'GET') =>
  new Promise<{ status: number; location: string; cookies: string[]; data: any }>((resolve, reject) => {
    const req = request(base + path, { method, headers: { host, cookie, ...headers } }, res => {
      let text = '';
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode!, location: res.headers.location ?? '', cookies: res.headers['set-cookie'] ?? [], data: text.startsWith('{') ? JSON.parse(text) : text }));
    });
    req.on('error', reject);
    req.end();
  });
const cookieOf = (cookies: string[], name: string) => cookies.map(value => value.split(';')[0]).find(value => value.startsWith(`${name}=`) && value.length > name.length + 1) ?? '';

async function signIn(person: number, next = '/') {
  const start = await get(`/api/auth/connect?next=${encodeURIComponent(next)}`);
  const flow = cookieOf(start.cookies, 'launch_connect');
  const answer = await fetch(`${start.location}&person=${person}`, { redirect: 'manual' });
  const back = new URL(answer.headers.get('location')!);
  const done = await get(back.pathname + back.search, flow);
  return { flow, back, done, session: cookieOf(done.cookies, 'packpanel_session') };
}

describe.skipIf(!base || !connect)('sign-in through CONNECT.', () => {
  it('opens a session, keeps the role from CONNECT. and lists the apps of the suite', async () => {
    expect((await get('/api/auth/options')).data).toEqual({ connect: true });
    const { done, session } = await signIn(1, '/packs/x?a=1');
    expect(done.location).toBe('/packs/x?a=1');
    const me = (await get('/api/auth/me', session)).data.user;
    expect(me).toMatchObject({ role: 'admin', name: 'Ada Test', email: 'ada@example.test', connect: true });
    expect((await get('/api/suite/apps', session)).data.apps.map((app: any) => app.id)).toEqual(['connect', 'launch', 'organize']);
    const out = await get('/api/auth/logout', session, { origin: `http://${host}` }, 'POST');
    expect(out.data.url).toContain(`${connect}/api/auth/end?id_token_hint=`);
    expect((await get('/api/auth/me', session)).status).toBe(401);
  });

  it('has no local accounts', async () => {
    const { session } = await signIn(1);
    const origin = { origin: `http://${host}` };
    for (const [method, url] of [['POST', '/api/auth/login'], ['PUT', '/api/auth/password'], ['POST', '/api/auth/2fa/setup'], ['POST', '/api/users']]) {
      expect((await get(url, session, origin, method)).status, url).toBe(403);
    }
  });

  it('gives new people reading rights and a distinct short name', async () => {
    const [first, second] = [await signIn(1), await signIn(3)];
    const [a, b] = await Promise.all([first, second].map(async ({ session }) => (await get('/api/auth/me', session)).data.user));
    expect(b.role).toBe('viewer');
    expect(b.id).not.toBe(a.id);
    expect(b.username).not.toBe(a.username);
  });

  it('refuses a replayed or foreign answer and never leaves the panel', async () => {
    const { flow, back } = await signIn(2);
    expect((await get(back.pathname + back.search, flow)).location).toBe('/login?error=connect');
    expect((await get(back.pathname + back.search)).location).toBe('/login?error=state');
    expect((await get('/api/auth/callback?code=x&state=y', flow)).location).toBe('/login?error=state');
    for (const next of ['//evil.test', 'https://evil.test', '/\\evil.test']) expect((await signIn(2, next)).done.location).toBe('/');
    const elsewhere = await get('/api/auth/connect', '', { host: 'other.test' });
    expect(elsewhere.location).toBe(`http://${host}/api/auth/connect?next=%2F`);
  });

  it('ends the session once CONNECT. closes the access', async () => {
    const { session } = await signIn(2);
    expect((await get('/api/auth/me', session)).status).toBe(200);
    await fetch(`${connect}/test/deny?person=2`);
    try {
      let status = 200;
      for (let n = 0; n < 40 && status === 200; n++) {
        await new Promise(resolve => setTimeout(resolve, 250));
        status = (await get('/api/auth/me', session)).status;
      }
      expect(status).toBe(401);
      expect((await signIn(2)).done.location).toBe('/login?error=access_denied');
    } finally { await fetch(`${connect}/test/allow?person=2`); }
    expect((await signIn(2)).session).not.toBe('');
  });
});
