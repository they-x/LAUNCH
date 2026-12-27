import fs from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { query } from '../../db';
import { DATA_DIR, config, publicConfigSchema, savePublicConfiguration, sftpAddress } from '../../config';
import { JobQueue } from '../../jobs/queue';
import { authenticateRequest, requireRole, recordAuditLog } from '../../auth/middleware';
import { sftpFingerprint } from '../../sftp/server';

export async function systemRoutes(server: FastifyInstance) {
  server.addHook('preHandler', authenticateRequest);

  const addresses = () => {
    const sftp = sftpAddress();
    return { adminFqdn: config.ADMIN_FQDN, filesFqdn: config.FILES_FQDN, filesBaseUrl: config.FILES_BASE_URL || undefined, sftpHost: sftp.host, sftpPort: sftp.port };
  };
  server.get('/public-config', async () => addresses());
  server.put('/public-config', { preHandler: requireRole(['admin']) }, async (req, reply) => {
    const parsed = publicConfigSchema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: 'Adresses publiques invalides' });
    savePublicConfiguration(parsed.data);
    await recordAuditLog(req.user!.userId, 'configure', 'system', 'public-config', parsed.data, req.ip);
    return addresses();
  });

  server.get('/status', { preHandler: requireRole(['admin']) }, async () => {
    const [disk, { rows: [counts] }, { rows: jobs }] = await Promise.all([
      fs.promises.statfs(DATA_DIR),
      query(`SELECT pg_database_size(current_database()) AS database, (SELECT COALESCE(SUM(size_bytes), 0) FROM objects) AS files,
        (SELECT COUNT(*) FROM objects) AS objects, (SELECT COUNT(*) FROM releases) AS versions,
        (SELECT updated_at > NOW() - INTERVAL '90 seconds' FROM system_settings WHERE key = 'worker_seen') AS worker`),
      query(`SELECT j.id, j.job_type, j.status, j.progress, j.error_message, j.result, j.created_at, j.completed_at, e.name AS pack, e.slug, u.username
        FROM jobs j LEFT JOIN endpoints e ON e.id = j.endpoint_id LEFT JOIN users u ON u.id = j.user_id ORDER BY j.created_at DESC LIMIT 50`)
    ]);
    return {
      disk: { total: disk.blocks * disk.bsize, free: disk.bavail * disk.bsize },
      database: Number(counts.database), files: Number(counts.files), objects: Number(counts.objects), versions: Number(counts.versions),
      worker: Boolean(counts.worker), sftp: { ...sftpAddress(), hostKey: sftpFingerprint() },
      tasks: jobs.map(job => ({ id: job.id, type: job.job_type, status: job.status, progress: job.progress, error: job.error_message, result: job.result, createdAt: job.created_at, completedAt: job.completed_at, pack: job.pack, slug: job.slug, user: job.username }))
    };
  });

  server.post('/cleanup', { preHandler: requireRole(['admin']) }, async (req, reply) => {
    const { rowCount } = await query(`SELECT 1 FROM jobs WHERE job_type = 'gc_orphan_objects' AND status IN ('pending', 'running')`);
    if (rowCount) return reply.status(409).send({ error: 'Un nettoyage est déjà en cours.' });
    const id = await JobQueue.enqueue('gc_orphan_objects', {}, { userId: req.user!.userId });
    await recordAuditLog(req.user!.userId, 'cleanup', 'system', 'storage', {}, req.ip);
    return reply.status(202).send({ id });
  });
}
