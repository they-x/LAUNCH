import os from 'node:os';
import fs from 'node:fs';
import { JobQueue } from './jobs/queue';
import type { JobRecord } from './jobs/types';
import { handleGarbageCollection } from './jobs/handlers/gc';
import { importArchive } from './packs/archive';
import { publishPack } from './packs/publish';
import { requireWorkspaces } from './packs/workspace';
import { mayPublishEndpoint, recordAuditLog } from './auth/middleware';
import { buildLauncherArtifact } from './build/launcher-builder';
import { refreshOutdatedBuilds, replaceOlderBuilds } from './build/launcher-refresh';
import { activeRevision, renewWindowsRuntimeFeed } from './build/runtime-release';
import { query } from './db';
import { OBJECTS_DIR, UPLOADS_DIR, ENDPOINTS_DIR, reloadPublicConfiguration } from './config';

const workerId = `worker_${os.hostname()}_${process.pid}`;
let isRunning = true;

for (const directory of [OBJECTS_DIR, UPLOADS_DIR]) fs.mkdirSync(directory, { recursive: true, mode: 0o750 });
// Nginx serves only this public subtree; private objects and uploads stay restricted.
fs.mkdirSync(ENDPOINTS_DIR, { recursive: true, mode: 0o755 });
fs.chmodSync(ENDPOINTS_DIR, 0o755);

const pause = (milliseconds: number) => new Promise(resolve => setTimeout(resolve, milliseconds));

async function runJob(job: JobRecord): Promise<unknown> {
  switch (job.type) {
    case 'build_launcher':
      reloadPublicConfiguration();
      if (await buildLauncherArtifact(job.payload.buildId, job.payload.instanceId)) await replaceOlderBuilds(job.payload.buildId);
      return;
    case 'import_archive':
      try {
        return await importArchive(job.payload, (done, total) => JobQueue.progress(job.id, done, total));
      } finally {
        if (job.payload.file) await fs.promises.rm(job.payload.file, { force: true });
      }
    case 'gc_orphan_objects':
      return handleGarbageCollection();
    default:
      throw new Error(`Unknown job type: ${job.type}`);
  }
}

async function runQueue(launcherOnly: boolean) {
  while (isRunning) {
    try {
      const job = await JobQueue.fetchNext(workerId, launcherOnly);
      if (!job) { await pause(1000); continue; }
      console.log(`[Worker] ${job.type} ${job.id} started`);
      const heartbeat = setInterval(() => { JobQueue.heartbeat(job.id, workerId).catch(() => {}); }, 30_000);
      try {
        const result = await runJob(job);
        await JobQueue.complete(job.id, result);
        console.log(`[Worker] ${job.type} ${job.id} completed`);
      } catch (error: any) {
        console.error(`[Worker] ${job.type} ${job.id} failed:`, error.message || error);
        await JobQueue.fail(job.id, error.message || String(error));
      } finally {
        clearInterval(heartbeat);
      }
    } catch (error) {
      console.error('[Worker] Queue error:', error);
      await pause(2000);
    }
  }
}

/** Publishes packs in automatic mode once their files stop changing. */
export async function publishPending(quietSeconds = 20) {
  const { rows } = await query(
    `SELECT id, slug, workspace_changed_by FROM endpoints
     WHERE auto_publish AND auto_publish_pending AND workspace_changed_at < NOW() - make_interval(secs => $1)
       AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.endpoint_id = endpoints.id AND j.job_type = 'import_archive' AND j.status IN ('pending', 'running'))`,
    [quietSeconds]);
  for (const pack of rows) {
    if (!await mayPublishEndpoint(pack.workspace_changed_by, pack.id)) {
      await query('UPDATE endpoints SET auto_publish_pending = FALSE WHERE id = $1', [pack.id]);
      continue;
    }
    try {
      const release = await publishPack(pack.id, pack.workspace_changed_by, { automatic: true });
      if (release) {
        console.log(`[Worker] ${pack.slug} published automatically (v${release.version})`);
        await recordAuditLog(pack.workspace_changed_by, 'publish', 'pack', pack.id, { slug: pack.slug, version: release.version, automatic: true });
      }
    } catch (error: any) {
      console.error(`[Worker] Automatic publication of ${pack.slug} failed:`, error.message);
      await query('UPDATE endpoints SET auto_publish_pending = FALSE WHERE id = $1', [pack.id]);
    }
  }
}

async function runSchedule() {
  let lastCleanup = Date.now();
  let lastRenewal = 0;
  let lastReload = 0;
  let lastRefresh = 0;
  while (isRunning) {
    try {
      const now = Date.now();
      if (now - lastReload > 30_000) {
        lastReload = now;
        reloadPublicConfiguration();
        await query(`INSERT INTO system_settings (key, value) VALUES ('worker_seen', to_jsonb($1::text)) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`, [workerId]);
      }
      if (now - lastRenewal > 24 * 3600_000) {
        lastRenewal = now;
        await renewWindowsRuntimeFeed().catch(error => console.error('[Worker] Launcher update metadata renewal failed:', error.message));
      }
      if (now - lastRefresh > 60_000) {
        lastRefresh = now;
        const revision = await activeRevision();
        const started = revision ? await refreshOutdatedBuilds(revision) : 0;
        if (started) console.log(`[Worker] ${started} installers to replace with launcher ${revision!.slice(0, 7)}`);
      }
      if (now - lastCleanup > 6 * 3600_000) { lastCleanup = now; await JobQueue.enqueue('gc_orphan_objects', {}); }
      await publishPending();
    } catch (error) {
      console.error('[Worker] Schedule error:', error);
    }
    await pause(3000);
  }
}

if (require.main === module) {
  for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => {
    console.log(`[Worker] ${signal} received, stopping after the current job`);
    isRunning = false;
  });
  console.log(`[Worker] Started ${workerId}`);
  requireWorkspaces().then(() => Promise.all([runQueue(false), runQueue(false), runQueue(true), runSchedule()])).then(() => process.exit(0), error => { console.error('[Worker]', error.message); process.exit(1); });
}
