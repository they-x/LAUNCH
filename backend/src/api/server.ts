import { requireWorkspaces } from '../packs/workspace';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import type { Server as SftpServer } from 'ssh2';
import { config } from '../config';
import { query } from '../db';
import { authenticateRequest, enforceOriginCheck } from '../auth/middleware';
import { checkConnectAccess, suiteApps } from '../auth/connect';
import { liveUpdates } from './sse';
import { authRoutes } from './routes/auth';
import { accountRoutes } from './routes/account';
import { userRoutes } from './routes/users';
import { catalogRoutes } from './routes/catalog';
import { systemRoutes } from './routes/system';
import { compatibilityRoutes } from './routes/compat';
import { playerServicesRoutes } from './routes/player-services';
import { playerRoutes } from './routes/player';
import { packRoutes } from './packs/packs';
import { fileRoutes } from './packs/files';
import { launcherRoutes, mediaRoutes } from './packs/launcher';
import { integrationRoutes } from './packs/integrations';
import { botRoutes } from './packs/bot';
import { integrationServiceRoutes } from './routes/integrations';
import { startSftpServer } from '../sftp/server';

const { version } = require('../../package.json') as { version: string };
const server = Fastify({
  trustProxy: true,
  logger: { level: process.env.NODE_ENV === 'production' ? 'info' : 'warn' },
  bodyLimit: 10 * 1024 * 1024,
  // Large transfers have no fixed duration.
  requestTimeout: 0
});

async function main() {
  await server.register(cookie, { secret: config.SESSION_SECRET });
  server.addHook('preHandler', enforceOriginCheck);

  server.setErrorHandler((error, request, reply) => {
    const err = error as Error & { statusCode?: number; code?: string };
    if (err.name === 'PackError') return reply.status(err.statusCode!).send({ error: err.message, code: err.code });
    if (err.code === '22P02' && err.message.includes('type uuid')) return reply.status(400).send({ error: 'Identifiant invalide' });
    if (err.code === '23505') return reply.status(409).send({ error: 'Cette valeur est déjà utilisée.' });
    if (err.code === 'ENOSPC') {
      request.log.error({ err }, 'Disk full');
      return reply.status(507).send({ error: 'Le disque du serveur est plein.' });
    }
    if (err.code === 'FST_ERR_CTP_BODY_TOO_LARGE') return reply.status(413).send({ error: 'Fichier trop volumineux' });
    const statusCode = err.statusCode || 500;
    if (statusCode >= 500) request.log.error({ err }, 'Request failed');
    return reply.status(statusCode).send({ error: statusCode >= 500 ? 'Erreur interne du serveur' : err.message });
  });

  server.get('/api/health', async (req, reply) => {
    try { await query('SELECT 1'); }
    catch (error) {
      req.log.error({ err: error }, 'Database readiness check failed');
      return reply.status(503).send({ status: 'unavailable' });
    }
    return { status: 'ok', version, timestamp: new Date().toISOString() };
  });
  server.get('/api/events', { preHandler: [authenticateRequest] }, async (req, reply) => liveUpdates.add(req, reply));

  server.get('/api/suite/apps', { preHandler: [authenticateRequest] }, async (req, reply) =>
    reply.header('Cache-Control', 'private, no-store').send({ apps: await suiteApps(req.user!.userId) }));

  await server.register(authRoutes, { prefix: '/api/auth' });
  await server.register(accountRoutes, { prefix: '/api/account' });
  await server.register(userRoutes, { prefix: '/api' });
  await server.register(systemRoutes, { prefix: '/api/system' });
  await server.register(async packs => {
    packs.addHook('preHandler', authenticateRequest);
    await packs.register(packRoutes);
    await packs.register(fileRoutes);
    await packs.register(launcherRoutes);
    await packs.register(integrationRoutes);
    await packs.register(botRoutes);
  }, { prefix: '/api/packs' });
  await server.register(catalogRoutes, { prefix: '/api/v2' });
  await server.register(mediaRoutes, { prefix: '/api/v2' });
  await server.register(playerRoutes, { prefix: '/api/v2' });
  await server.register(playerServicesRoutes, { prefix: '/api/v2/player-services' });
  await server.register(integrationServiceRoutes, { prefix: '/api/v2/player-services' });
  await server.register(compatibilityRoutes, { prefix: '/api/v2' });

  let sftp: SftpServer | null = null;
  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    server.log.info(`${signal} received, stopping`);
    liveUpdates.stop();
    sftp?.close();
    setTimeout(() => process.exit(0), 8000).unref();
    await server.close();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));

  await requireWorkspaces();
  liveUpdates.start();
  setInterval(() => void checkConnectAccess().catch(error => server.log.warn({ err: error }, 'CONNECT. access check failed')), config.CONNECT_CHECK_SECONDS * 1000).unref();
  await server.listen({ port: config.PORT, host: config.HOST });
  // The panel stays usable when only the SFTP port is taken.
  if (config.SFTP_PORT) sftp = await startSftpServer(server.log).catch(error => { server.log.error({ err: error }, 'SFTP server unavailable'); return null; });
}

main().catch(error => {
  server.log.error(error);
  process.exit(1);
});
