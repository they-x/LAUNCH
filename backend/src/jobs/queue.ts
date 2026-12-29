import { query } from '../db';
import { JobRecord, JobType } from './types';

interface EnqueueOptions {
  maxAttempts?: number;
  priority?: number;
  endpointId?: string | null;
  userId?: string | null;
  execute?: typeof query;
}

const announce = (id: string) => query(`SELECT pg_notify('packpanel', $1)`, [JSON.stringify({ type: 'task', id })]);

export class JobQueue {
  static async enqueue(type: JobType, payload: unknown, options: EnqueueOptions = {}): Promise<string> {
    const { maxAttempts = 1, priority = 0, endpointId = null, userId = null, execute = query } = options;
    const { rows } = await execute(
      `INSERT INTO jobs (job_type, payload, max_attempts, endpoint_id, user_id, priority) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [type, JSON.stringify(payload), maxAttempts, endpointId, userId, priority]);
    return rows[0].id;
  }

  /** Takes the next job, or one whose worker stopped answering. Jobs of one pack run in order, one at a time. */
  static async fetchNext(workerId: string, launcherOnly = false): Promise<JobRecord | null> {
    const { rows } = await query(
      `UPDATE jobs SET status = 'running', locked_by = $1, started_at = NOW(), heartbeat_at = NOW(), attempts = attempts + 1
       WHERE id = (
         SELECT id FROM jobs
         WHERE (job_type = 'build_launcher') = $2
           AND (status = 'pending' OR (status = 'running' AND heartbeat_at < NOW() - INTERVAL '2 minutes'))
           AND NOT EXISTS (
             SELECT 1 FROM jobs earlier WHERE earlier.endpoint_id = jobs.endpoint_id AND earlier.id <> jobs.id
               AND (earlier.job_type = 'build_launcher') = $2
               AND (earlier.status = 'running' OR (earlier.status = 'pending' AND (earlier.created_at, earlier.id) < (jobs.created_at, jobs.id))))
         ORDER BY priority DESC, created_at ASC LIMIT 1 FOR UPDATE SKIP LOCKED
       ) RETURNING *`, [workerId, launcherOnly]);
    return rows[0] ? { ...rows[0], type: rows[0].job_type } as JobRecord : null;
  }

  static async heartbeat(jobId: string, workerId: string): Promise<void> {
    await query(`UPDATE jobs SET heartbeat_at = NOW() WHERE id = $1 AND locked_by = $2 AND status = 'running'`, [jobId, workerId]);
  }

  static async progress(jobId: string, done: number, total: number): Promise<void> {
    await query('UPDATE jobs SET progress = $2, heartbeat_at = NOW() WHERE id = $1', [jobId, JSON.stringify({ done, total })]);
    await announce(jobId);
  }

  static async complete(jobId: string, result: unknown = null): Promise<void> {
    await query(`UPDATE jobs SET status = 'completed', completed_at = NOW(), error_message = NULL, result = $2 WHERE id = $1`,
      [jobId, result ? JSON.stringify(result) : null]);
    await announce(jobId);
  }

  static async fail(jobId: string, message: string): Promise<void> {
    await query(
      `UPDATE jobs SET status = CASE WHEN attempts < max_attempts THEN 'pending' ELSE 'failed' END, locked_by = NULL,
         completed_at = CASE WHEN attempts < max_attempts THEN NULL ELSE NOW() END, error_message = $2 WHERE id = $1`, [jobId, message]);
    await announce(jobId);
  }
}
