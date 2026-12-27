import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { query } from '../../db';
import { verifyPassword, hashPassword } from '../../auth/argon2';
import { createSession, revokeSession, revokeAllUserSessionsExcept, SESSION_COOKIE_NAME } from '../../auth/tokens';
import { connectEnabled, finishSignIn, panelUrl, readFlow, rememberAccount, safeNext, signFlow, signOutUrl, startSignIn } from '../../auth/connect';
import { authenticateRequest, recordAuditLog } from '../../auth/middleware';
import {
  generateTotpSecret,
  generateRecoveryCodes,
  getOtpAuthUri,
  verifyTOTP,
  hashRecoveryCode,
  verifyRecoveryCode
} from '../../auth/totp';

const FLOW_COOKIE = 'launch_connect';
const isSecure = (req: FastifyRequest) => req.protocol === 'https' || Boolean(req.headers.origin?.startsWith('https:'));
async function openSession(req: FastifyRequest, reply: FastifyReply, userId: string, idToken?: string) {
  const { sessionId, token } = await createSession(userId, req.ip, req.headers['user-agent'], idToken);
  reply.setCookie(SESSION_COOKIE_NAME, `${sessionId}:${token}`, {
    path: '/', httpOnly: true, sameSite: 'lax', maxAge: 7 * 24 * 60 * 60,
    // The panel also works on a local network without HTTPS.
    secure: isSecure(req)
  });
  return `${sessionId}:${token}`;
}

interface LoginRateLimit {
  attempts: number;
  blockedUntil: number;
}
const loginRateLimitMap = new Map<string, LoginRateLimit>();

export async function authRoutes(fastify: FastifyInstance) {
  fastify.get('/options', async () => ({ connect: connectEnabled() }));

  fastify.get('/connect', async (req, reply) => {
    const next = safeNext((req.query as { next?: string }).next);
    if (!connectEnabled()) return reply.redirect('/login');
    // CONNECT. always returns to the main address, so the sign-in must start there too.
    if (new URL(panelUrl()).host !== req.host) return reply.redirect(`${panelUrl()}/api/auth/connect?next=${encodeURIComponent(next)}`);
    try {
      const { url, flow } = await startSignIn(next);
      reply.setCookie(FLOW_COOKIE, signFlow(flow), { path: '/api/auth', httpOnly: true, sameSite: 'lax', maxAge: 600, secure: panelUrl().startsWith('https:') });
      return reply.header('Cache-Control', 'no-store').redirect(url);
    } catch (error) {
      req.log.warn({ err: error }, 'CONNECT. unavailable');
      return reply.redirect('/login?error=connect');
    }
  });

  fastify.get('/callback', async (req, reply) => {
    const { code, state, error } = req.query as { code?: string; state?: string; error?: string };
    const flow = readFlow(req.cookies[FLOW_COOKIE]);
    reply.clearCookie(FLOW_COOKIE, { path: '/api/auth' }).header('Cache-Control', 'no-store');
    if (error) return reply.redirect(`/login?error=${error === 'access_denied' ? 'access_denied' : 'connect'}`);
    if (!flow || !code || state !== flow.state) return reply.redirect('/login?error=state');
    try {
      const { claims, idToken } = await finishSignIn(code, flow);
      const account = await rememberAccount(claims);
      await openSession(req, reply, account.id, idToken);
      await recordAuditLog(account.id, 'login', 'user', account.id, { username: account.username, connect: true }, req.ip);
      return reply.redirect(flow.next);
    } catch (failure) {
      req.log.warn({ err: failure }, 'CONNECT. sign-in refused');
      return reply.redirect('/login?error=connect');
    }
  });

  // With CONNECT. there are no local accounts: no password sign-in, no password or second step to manage here.
  const localOnly = async (_req: FastifyRequest, reply: FastifyReply) => {
    if (connectEnabled()) return reply.status(403).send({ error: 'La connexion se fait avec CONNECT.' });
  };

  // Login
  fastify.post('/login', { preHandler: [localOnly] }, async (req, reply) => {
    const ip = req.ip;
    const now = Date.now();
    const rate = loginRateLimitMap.get(ip);
    if (rate && rate.blockedUntil > now) {
      const waitSec = Math.ceil((rate.blockedUntil - now) / 1000);
      reply.header('Retry-After', waitSec);
      return reply.status(429).send({
        error: `Trop d’essais. Réessaie dans ${waitSec} secondes.`
      });
    }

    const bodySchema = z.object({
      username: z.string().min(1),
      password: z.string().min(1),
      totpCode: z.string().optional(),
      cookieOnly: z.boolean().optional()
    });

    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Identifiants invalides' });
    }

    const { username, password, totpCode, cookieOnly } = parsed.data;

    const res = await query('SELECT id, username, password_hash, role, totp_secret, totp_enabled, totp_recovery_codes FROM users WHERE username = $1', [username]);
    if (res.rows.length === 0) {
      const current = loginRateLimitMap.get(ip) || { attempts: 0, blockedUntil: 0 };
      current.attempts += 1;
      if (current.attempts >= 5) current.blockedUntil = now + 5 * 60 * 1000;
      loginRateLimitMap.set(ip, current);
      return reply.status(401).send({ error: 'Nom d’utilisateur ou mot de passe incorrect' });
    }

    const user = res.rows[0];
    const valid = await verifyPassword(user.password_hash, password);
    if (!valid) {
      const current = loginRateLimitMap.get(ip) || { attempts: 0, blockedUntil: 0 };
      current.attempts += 1;
      if (current.attempts >= 5) current.blockedUntil = now + 5 * 60 * 1000;
      loginRateLimitMap.set(ip, current);
      return reply.status(401).send({ error: 'Nom d’utilisateur ou mot de passe incorrect' });
    }

    // Two-Factor Authentication check if enabled
    if (user.totp_enabled) {
      if (!totpCode || totpCode.trim() === '') {
        return reply.send({
          require2FA: true,
          message: 'Code d’authentification à deux facteurs (2FA) requis'
        });
      }

      const validTotp = verifyTOTP(totpCode, user.totp_secret);
      let isRecoveryCode = false;

      if (!validTotp && user.totp_recovery_codes && Array.isArray(user.totp_recovery_codes)) {
        const result = verifyRecoveryCode(totpCode, user.totp_recovery_codes, user.id);
        if (result.valid && result.matchingHash) {
          const consumed = await query(
            `UPDATE users SET totp_recovery_codes = array_remove(totp_recovery_codes, $2)
             WHERE id = $1 AND totp_enabled AND $2 = ANY(totp_recovery_codes)`, [user.id, result.matchingHash]);
          isRecoveryCode = Boolean(consumed.rowCount);
        }
      }

      if (!validTotp && !isRecoveryCode) {
        const current = loginRateLimitMap.get(ip) || { attempts: 0, blockedUntil: 0 };
        current.attempts += 1;
        if (current.attempts >= 5) current.blockedUntil = now + 5 * 60 * 1000;
        loginRateLimitMap.set(ip, current);
        return reply.status(401).send({ error: 'Code 2FA invalide ou expiré' });
      }
    }

    // Login success: reset rate limit counter
    loginRateLimitMap.delete(ip);

    const token = await openSession(req, reply, user.id);

    await query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [user.id]);
    await recordAuditLog(user.id, 'login', 'user', user.id, { username, twoFactorUsed: user.totp_enabled }, ip);

    return reply.header('Cache-Control', 'no-store').send({
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
        totp_enabled: user.totp_enabled
      },
      ...(cookieOnly ? {} : { token })
    });
  });

  // Logout
  fastify.post('/logout', { preHandler: [authenticateRequest] }, async (req, reply) => {
    const { rows: [row] } = await query('SELECT s.id_token, u.connect_id FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = $1', [req.user!.sessionId]);
    await revokeSession(req.user!.sessionId);
    await recordAuditLog(req.user!.userId, 'logout', 'user', req.user!.userId, {}, req.ip);

    reply.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    return reply.send({ success: true, url: row?.connect_id && connectEnabled() ? await signOutUrl(row.id_token) : '/login?out=1' });
  });

  // Me (current authenticated user)
  fastify.get('/me', { preHandler: [authenticateRequest] }, async (req, reply) => {
    const userRes = await query('SELECT id, username, role, totp_enabled, display_name, email, avatar, connect_id FROM users WHERE id = $1', [req.user!.userId]);
    if (userRes.rows.length === 0) {
      return reply.status(404).send({ error: 'Utilisateur introuvable' });
    }
    const u = userRes.rows[0];
    return reply.send({
      user: {
        ...req.user,
        id: u.id,
        totp_enabled: u.totp_enabled,
        name: u.display_name || u.username,
        email: u.email,
        avatar: u.avatar,
        connect: Boolean(u.connect_id)
      }
    });
  });

  // 2FA: Initiate Setup (supports both GET and POST)
  const handle2faSetup = async (req: any, reply: any) => {
    const secret = generateTotpSecret();
    const recoveryCodes = generateRecoveryCodes(8);
    const hashedCodes = recoveryCodes.map(c => hashRecoveryCode(c, req.user!.userId));
    const otpauthUri = getOtpAuthUri(req.user!.username, secret);

    const updated = await query(
      `UPDATE users
       SET totp_secret = $1, totp_recovery_codes = $2
       WHERE id = $3 AND NOT totp_enabled`,
      [secret, hashedCodes, req.user!.userId]
    );
    if (!updated.rowCount) return reply.status(409).send({ error: 'La double authentification est déjà activée.' });

    return reply.send({
      secret,
      otpauthUri,
      otpauthUrl: otpauthUri,
      recoveryCodes
    });
  };

  fastify.get('/2fa/setup', { preHandler: [authenticateRequest, localOnly] }, handle2faSetup);
  fastify.post('/2fa/setup', { preHandler: [authenticateRequest, localOnly] }, handle2faSetup);

  // 2FA: Confirm & Enable
  fastify.post('/2fa/enable', { preHandler: [authenticateRequest, localOnly] }, async (req, reply) => {
    const schema = z.object({
      code: z.string().optional(),
      totpCode: z.string().optional()
    }).refine(data => !!(data.code || data.totpCode), {
      message: 'Code 2FA requis'
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Code 2FA requis' });
    }

    const token = (parsed.data.code || parsed.data.totpCode)!.trim();

    const userRes = await query('SELECT totp_secret FROM users WHERE id = $1', [req.user!.userId]);
    const secret = userRes.rows[0]?.totp_secret;
    if (!secret) {
      return reply.status(400).send({ error: 'Configuration 2FA non initialisée' });
    }

    const valid = verifyTOTP(token, secret);
    if (!valid) {
      return reply.status(400).send({ error: 'Code d’authentification incorrect ou expiré' });
    }

    await query('UPDATE users SET totp_enabled = TRUE WHERE id = $1', [req.user!.userId]);
    await recordAuditLog(req.user!.userId, 'enable_2fa', 'user', req.user!.userId, {}, req.ip);

    return reply.send({ success: true, message: 'Authentification à 2 facteurs (2FA) activée avec succès !' });
  });

  // 2FA: Disable
  fastify.post('/2fa/disable', { preHandler: [authenticateRequest, localOnly] }, async (req, reply) => {
    const schema = z.object({
      password: z.string().min(1)
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Mot de passe requis' });
    }

    const userRes = await query('SELECT password_hash FROM users WHERE id = $1', [req.user!.userId]);
    const valid = await verifyPassword(userRes.rows[0].password_hash, parsed.data.password);
    if (!valid) {
      return reply.status(400).send({ error: 'Mot de passe incorrect' });
    }

    await query('UPDATE users SET totp_enabled = FALSE, totp_secret = NULL, totp_recovery_codes = \'{}\' WHERE id = $1', [req.user!.userId]);
    await recordAuditLog(req.user!.userId, 'disable_2fa', 'user', req.user!.userId, {}, req.ip);

    return reply.send({ success: true, message: 'Double authentification (2FA) désactivée' });
  });

  // Update password (requires current password and revokes all other sessions)
  fastify.put('/password', { preHandler: [authenticateRequest, localOnly] }, async (req, reply) => {
    const bodySchema = z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(10, 'Le mot de passe doit contenir au moins 10 caractères'),
    });

    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0].message });
    }

    const { currentPassword, newPassword } = parsed.data;
    if (!(/[A-Z]/.test(newPassword) && /[a-z]/.test(newPassword) && /[0-9]/.test(newPassword))) {
      return reply.status(400).send({
        error: 'Le mot de passe doit comporter au moins 1 majuscule, 1 minuscule et 1 chiffre.'
      });
    }

    const userRes = await query('SELECT password_hash FROM users WHERE id = $1', [req.user!.userId]);
    const valid = await verifyPassword(userRes.rows[0].password_hash, currentPassword);
    if (!valid) {
      return reply.status(400).send({ error: 'Mot de passe actuel incorrect' });
    }

    const newHash = await hashPassword(newPassword);
    await query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [newHash, req.user!.userId]);
    await revokeAllUserSessionsExcept(req.user!.userId, req.user!.sessionId);
    await recordAuditLog(req.user!.userId, 'password_change', 'user', req.user!.userId, {}, req.ip);

    return reply.send({ success: true, message: 'Mot de passe mis à jour avec succès' });
  });
}

