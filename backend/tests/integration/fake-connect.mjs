// Stand-in for CONNECT. used by the tests: OpenID Connect provider and list of apps, with three fixed accounts.
// node fake-connect.mjs <port> <client secret>
import http from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';

const port = Number(process.argv[2]);
const secret = process.argv[3];
const base = `http://127.0.0.1:${port}`;
const issuer = `${base}/api/auth`;
const { publicKey, privateKey } = await generateKeyPair('RS256');
const jwk = { ...await exportJWK(publicKey), kid: 'test', alg: 'RS256', use: 'sig' };
const people = {
  1: { sub: '1', name: 'Ada Test', email: 'ada@example.test', app_role: 'admin' },
  2: { sub: '2', name: 'Béa Essai', email: 'bea@example.test', app_role: 'user' },
  3: { sub: '3', name: 'Ada Test', email: 'ada2@example.test', app_role: 'user' }
};
const denied = new Set();
const codes = new Map();
const tokens = new Map();
const isClient = (header, decode = value => value) => {
  const [id, value] = Buffer.from((header ?? '').replace(/^Basic /, ''), 'base64').toString().split(':');
  return decode(id) === 'launch' && decode(value ?? '') === secret;
};

http.createServer(async (req, res) => {
  const url = new URL(req.url, base);
  const json = (value, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const form = new URLSearchParams(Buffer.concat(chunks).toString());
  switch (url.pathname) {
    case '/api/auth/.well-known/openid-configuration':
      return json({ issuer, authorization_endpoint: `${issuer}/authorize`, token_endpoint: `${issuer}/token`, userinfo_endpoint: `${issuer}/userinfo`, jwks_uri: `${issuer}/jwks`, end_session_endpoint: `${issuer}/end` });
    case '/api/auth/jwks': return json({ keys: [jwk] });
    case '/api/auth/authorize': {
      const person = url.searchParams.get('person');
      if (!person) {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        return res.end(`<h1>Faux CONNECT.</h1>${Object.values(people).map(p => `<p><a href="${url.pathname}${url.search}&amp;person=${p.sub}">${p.name} ${p.sub}</a></p>`).join('')}`);
      }
      const back = new URL(url.searchParams.get('redirect_uri'));
      back.searchParams.set('state', url.searchParams.get('state'));
      if (denied.has(person)) back.searchParams.set('error', 'access_denied');
      else {
        const code = randomUUID();
        codes.set(code, { person, nonce: url.searchParams.get('nonce'), challenge: url.searchParams.get('code_challenge') });
        back.searchParams.set('code', code);
      }
      res.writeHead(302, { location: back.toString() });
      return res.end();
    }
    case '/api/auth/token': {
      const grant = codes.get(form.get('code'));
      codes.delete(form.get('code'));
      if (!isClient(req.headers.authorization, decodeURIComponent) || !grant || createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url') !== grant.challenge) return json({ error: 'invalid_grant' }, 400);
      const { sub, app_role } = people[grant.person];
      const access = randomUUID();
      tokens.set(access, grant.person);
      const id = await new SignJWT({ nonce: grant.nonce, app_role }).setProtectedHeader({ alg: 'RS256', kid: 'test' }).setSubject(sub).setIssuer(issuer).setAudience('launch').setIssuedAt().setExpirationTime('5m').sign(privateKey);
      return json({ id_token: id, access_token: access });
    }
    case '/api/auth/userinfo': return json(people[tokens.get((req.headers.authorization ?? '').slice(7))] ?? {});
    case '/api/auth/end':
      res.writeHead(302, { location: url.searchParams.get('post_logout_redirect_uri') });
      return res.end();
    case '/api/federation/launch/apps': {
      if (!isClient(req.headers.authorization)) return json({ error: 'client' }, 401);
      const user = String(req.headers['x-connect-user']);
      if (!people[user] || denied.has(user)) return json({ error: 'forbidden' }, 403);
      return json({ apps: [
        { id: 'connect', name: 'CONNECT.', uri: base, icon: null, social: false },
        { id: 'launch', name: 'LAUNCH', uri: 'http://localhost:5190', icon: null, social: false },
        { id: 'organize', name: 'ORGANIZE.', uri: 'https://organize.example.test', icon: null, social: false }
      ] });
    }
    // Test controls
    case '/test/deny': denied.add(url.searchParams.get('person')); return json({});
    case '/test/allow': denied.delete(url.searchParams.get('person')); return json({});
    default: return json({ error: 'not_found' }, 404);
  }
}).listen(port, '127.0.0.1');
