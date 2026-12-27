import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { JWTPayload } from 'jose';
import { config } from '../config';
import { query, withTransaction } from '../db';
import { disconnectUser } from '../sftp/server';

/** Sign-in through CONNECT., the account service of the They X. suite (OpenID Connect, code + PKCE + nonce). */
const CALLBACK = '/api/auth/callback';
export const connectEnabled = () => Boolean(config.CONNECT_URL && config.CONNECT_CLIENT_SECRET && config.PANEL_URL);
const connectUrl = () => config.CONNECT_URL.replace(/\/+$/, '');
export const panelUrl = () => config.PANEL_URL.replace(/\/+$/, '');

interface Discovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  userinfo_endpoint: string;
  jwks_uri: string;
  end_session_endpoint?: string;
}
let discovered: { document: Discovery; at: number; keys: ReturnType<typeof createRemoteJWKSet> } | null = null;

async function discover() {
  if (discovered && Date.now() - discovered.at < 3600_000) return discovered;
  const response = await fetch(`${connectUrl()}/api/auth/.well-known/openid-configuration`, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`CONNECT. discovery failed: HTTP ${response.status}`);
  const document = await response.json() as Discovery;
  discovered = { document, at: Date.now(), keys: createRemoteJWKSet(new URL(document.jwks_uri)) };
  return discovered;
}

export interface Flow { state: string; nonce: string; verifier: string; next: string; exp: number }
const mac = (body: string) => createHmac('sha256', config.SESSION_SECRET).update(`connect:${body}`).digest();

export function signFlow(flow: Flow): string {
  const body = Buffer.from(JSON.stringify(flow)).toString('base64url');
  return `${body}.${mac(body).toString('base64url')}`;
}
export function readFlow(raw: string | undefined): Flow | null {
  const [body, signature] = (raw ?? '').split('.');
  if (!body || !signature) return null;
  const given = Buffer.from(signature, 'base64url');
  const expected = mac(body);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const flow = JSON.parse(Buffer.from(body, 'base64url').toString()) as Flow;
  return flow.exp > Date.now() ? flow : null;
}
/** Only pages of this panel. */
export const safeNext = (next: unknown) =>
  typeof next === 'string' && /^\/(?![/\\])/.test(next) && !/[\u0000-\u001f]/.test(next) ? next : '/';

export async function startSignIn(next: string): Promise<{ url: string; flow: Flow }> {
  const { document } = await discover();
  const token = (bytes: number) => randomBytes(bytes).toString('base64url');
  const flow: Flow = { state: token(24), nonce: token(24), verifier: token(48), next: safeNext(next), exp: Date.now() + 10 * 60_000 };
  const url = new URL(document.authorization_endpoint);
  url.search = new URLSearchParams({
    response_type: 'code', client_id: config.CONNECT_CLIENT_ID, redirect_uri: panelUrl() + CALLBACK, scope: 'openid profile email',
    state: flow.state, nonce: flow.nonce, code_challenge: createHash('sha256').update(flow.verifier).digest('base64url'), code_challenge_method: 'S256'
  }).toString();
  return { url: url.toString(), flow };
}

export interface Claims extends JWTPayload { sub: string; name?: string; email?: string; picture?: string; app_role?: string }
const basic = (encode: (value: string) => string = value => value) =>
  'Basic ' + Buffer.from(`${encode(config.CONNECT_CLIENT_ID)}:${encode(config.CONNECT_CLIENT_SECRET)}`).toString('base64');

export async function finishSignIn(code: string, flow: Flow): Promise<{ claims: Claims; idToken: string }> {
  const { document, keys } = await discover();
  const response = await fetch(document.token_endpoint, {
    method: 'POST', signal: AbortSignal.timeout(10_000),
    headers: { authorization: basic(encodeURIComponent), 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: panelUrl() + CALLBACK, code_verifier: flow.verifier })
  });
  const body = await response.json().catch(() => ({})) as { id_token?: string; access_token?: string; error?: string };
  if (!response.ok || !body.id_token) throw new Error(`CONNECT. refused the code: ${body.error ?? response.status}`);
  const { payload } = await jwtVerify(body.id_token, keys, { issuer: document.issuer, audience: config.CONNECT_CLIENT_ID });
  if (payload.nonce !== flow.nonce || typeof payload.sub !== 'string' || !payload.sub) throw new Error('Invalid identity token');
  const claims = payload as Claims;
  if (body.access_token && (!claims.name || !claims.email)) {
    // The name, address and picture are only in userinfo with this flow.
    const info = await fetch(document.userinfo_endpoint, { headers: { authorization: `Bearer ${body.access_token}` }, signal: AbortSignal.timeout(8000) })
      .then(result => result.ok ? result.json() as Promise<Claims> : null).catch(() => null);
    if (info?.sub === claims.sub) {
      claims.name ??= info.name;
      claims.email ??= info.email;
      claims.picture ??= info.picture;
    }
  }
  return { claims, idToken: body.id_token };
}

export async function signOutUrl(idToken: string | null): Promise<string> {
  const document = await discover().then(result => result.document, () => null);
  if (!document?.end_session_endpoint) return '/login?out=1';
  const url = new URL(document.end_session_endpoint);
  url.search = new URLSearchParams({
    ...(idToken ? { id_token_hint: idToken } : {}), client_id: config.CONNECT_CLIENT_ID, post_logout_redirect_uri: `${panelUrl()}/login?out=1`
  }).toString();
  return url.toString();
}

const loginName = (claims: Claims) =>
  (claims.name || claims.email?.split('@')[0] || 'compte').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'compte';

/**
 * Keeps a copy of the account. CONNECT. decides who is an administrator. Everyone else starts as a reader,
 * then an administrator gives rights on packs. The short name never changes: it is also the SFTP login.
 */
export async function rememberAccount(claims: Claims): Promise<{ id: string; username: string }> {
  return withTransaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(7203001)');
    const { rows: [known] } = await client.query('SELECT id, username, role FROM users WHERE connect_id = $1', [claims.sub]);
    const admin = claims.app_role === 'admin';
    if (known) {
      const role = admin ? 'admin' : known.role === 'admin' && claims.app_role ? 'operator' : known.role;
      await client.query(
        `UPDATE users SET role = $2, display_name = COALESCE($3, display_name), email = COALESCE($4, email), avatar = $5,
         suspended_at = NULL, last_login_at = NOW(), updated_at = NOW() WHERE id = $1`,
        [known.id, role, claims.name ?? null, claims.email ?? null, claims.picture ?? null]);
      return { id: known.id, username: known.username };
    }
    const wanted = loginName(claims);
    let username = wanted;
    for (let n = 2; (await client.query('SELECT 1 FROM users WHERE username = $1', [username])).rowCount; n++) username = `${wanted}-${n}`;
    // "!" is never a valid hash, so this account has no local password.
    const { rows: [created] } = await client.query(
      `INSERT INTO users (id, username, password_hash, role, connect_id, display_name, email, avatar, last_login_at)
       VALUES ($1, $2, '!', $3, $4, $5, $6, $7, NOW()) RETURNING id, username`,
      [randomUUID(), username, admin ? 'admin' : 'viewer', claims.sub, claims.name ?? null, claims.email ?? null, claims.picture ?? null]);
    return created;
  });
}

export interface SuiteApp { id: string; name: string; uri: string | null; icon: string | null; social: boolean }
const suiteCache = new Map<string, { at: number; apps: SuiteApp[] }>();

/** Apps this account may open. "denied" means CONNECT. closed this panel to the account. */
async function askSuite(connectId: string): Promise<SuiteApp[] | 'denied' | null> {
  const response = await fetch(`${connectUrl()}/api/federation/${encodeURIComponent(config.CONNECT_CLIENT_ID)}/apps`, {
    headers: { authorization: basic(), 'x-connect-user': connectId }, redirect: 'error', signal: AbortSignal.timeout(8000)
  }).catch(() => null);
  if (response?.status === 403) return 'denied';
  if (!response?.ok) return null;
  const body = await response.json().catch(() => null) as { apps?: unknown[] } | null;
  if (!Array.isArray(body?.apps)) return null;
  return body.apps.flatMap((app: any) => typeof app?.id === 'string' && typeof app.name === 'string' ? [{
    id: app.id.slice(0, 100), name: app.name.slice(0, 100), social: app.social === true,
    uri: /^https?:\/\//.test(app.uri) ? String(app.uri) : null, icon: /^https:\/\//.test(app.icon) ? String(app.icon) : null
  }] : []);
}

export async function suiteApps(userId: string): Promise<SuiteApp[]> {
  if (!connectEnabled()) return [];
  const known = suiteCache.get(userId);
  if (known && Date.now() - known.at < 60_000) return known.apps;
  const { rows: [user] } = await query('SELECT connect_id FROM users WHERE id = $1', [userId]);
  if (!user?.connect_id) return [];
  const answer = await askSuite(user.connect_id);
  if (!Array.isArray(answer)) return known?.apps ?? [];
  if (suiteCache.size > 5000) suiteCache.clear();
  suiteCache.set(userId, { at: Date.now(), apps: answer });
  return answer;
}

/** Ends the sessions and SFTP access of accounts that CONNECT. no longer lets in. An unreachable CONNECT. changes nothing. */
export async function checkConnectAccess(): Promise<void> {
  if (!connectEnabled()) return;
  const { rows } = await query(
    `SELECT id, connect_id FROM users u WHERE connect_id IS NOT NULL AND suspended_at IS NULL AND (
       EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = u.id AND s.expires_at > NOW())
       OR EXISTS (SELECT 1 FROM sftp_passwords p WHERE p.user_id = u.id) OR EXISTS (SELECT 1 FROM sftp_keys k WHERE k.user_id = u.id))`);
  for (const user of rows) {
    if (await askSuite(user.connect_id) !== 'denied') continue;
    await query('UPDATE users SET suspended_at = NOW() WHERE id = $1', [user.id]);
    await query('DELETE FROM sessions WHERE user_id = $1', [user.id]);
    suiteCache.delete(user.id);
    disconnectUser(user.id);
  }
}
