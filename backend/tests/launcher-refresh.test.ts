import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

/** Needs an empty Postgres database of its own: PACKPANEL_TEST_DATABASE=postgres://… */
const database = process.env.PACKPANEL_TEST_DATABASE;
const OLD = 'a'.repeat(40), NOW = 'b'.repeat(40);

describe.skipIf(!database)('replacing installers of an older launcher', () => {
  let db: typeof import('../src/db'), refresh: typeof import('../src/build/launcher-refresh');
  let folder: string, instance: string, project: string, endpoint: string;

  beforeAll(async () => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'launch-refresh-'));
    process.env.DATABASE_URL = database;
    process.env.DATA_DIR = folder;
    process.env.SESSION_SECRET ||= 'x'.repeat(48);
    fs.mkdirSync(path.join(folder, 'builds'));
    db = await import('../src/db');
    refresh = await import('../src/build/launcher-refresh');
    const schema = fs.readFileSync(path.join(__dirname, '../src/db/schema.sql'), 'utf8');
    await db.query(schema);
    await db.query(schema); // an existing panel runs it again
  });
  afterAll(async () => { await db?.pool.end(); fs.rmSync(folder, { recursive: true, force: true }); });

  const pack = async () => {
    const slug = `pack-${randomUUID().slice(0, 8)}`;
    const { rows: [e] } = await db.query('INSERT INTO endpoints (name, slug) VALUES ($1, $1) RETURNING id', [slug]);
    const { rows: [p] } = await db.query('INSERT INTO launcher_projects (name, slug, title) VALUES ($1, $1, $1) RETURNING id', [slug]);
    const { rows: [i] } = await db.query(
      `INSERT INTO instances (name, slug, endpoint_id, launcher_project_id, launcher_enabled, minecraft_version, loader_type) VALUES ($1, $1, $2, $3, TRUE, '1.21.1', 'neoforge') RETURNING id`, [slug, e.id, p.id]);
    await db.query('INSERT INTO launcher_project_instances (launcher_project_id, instance_id, is_default, sort_order) VALUES ($1, $2, TRUE, 0)', [p.id, i.id]);
    return { endpoint: e.id, project: p.id, instance: i.id };
  };
  const build = async (os: string, revision: string | null, shared: boolean, more: { status?: string; format?: string; automatic?: boolean; ago?: string; in?: { project: string; instance: string } } = {}) => {
    const file = path.join(folder, 'builds', `${randomUUID()}.bin`);
    fs.writeFileSync(file, 'x'); fs.writeFileSync(file + '.update.json', '{}');
    const { rows: [row] } = await db.query(
      `INSERT INTO launcher_builds (launcher_project_id, instance_id, version, target_os, status, artifact_format, artifact_path, revision, shared_at, automatic, completed_at)
       VALUES ($1, $2, '1.0.0', $3, $4, $5, $6, $7, CASE WHEN $8 THEN NOW() END, $9, NOW() - $10::interval) RETURNING id`,
      [more.in?.project ?? project, more.in?.instance ?? instance, os, more.status ?? 'completed', more.format ?? 'native', file, revision, shared, more.automatic ?? false, more.ago ?? '1 hour']);
    return { id: row.id as string, file };
  };
  const waiting = async () => (await db.query(`SELECT b.id, b.target_os, b.instance_id, b.artifact_format, b.automatic, j.priority FROM launcher_builds b JOIN jobs j ON j.payload->>'buildId' = b.id::text WHERE b.status = 'pending' ORDER BY b.target_os`)).rows;
  const finish = async (id: string, revision = NOW) => {
    await db.query(`UPDATE launcher_builds SET status = 'completed', revision = $2, completed_at = NOW() WHERE id = $1`, [id, revision]);
    await refresh.replaceOlderBuilds(id);
  };
  const state = async (id: string) => (await db.query('SELECT shared_at IS NOT NULL AS shared, removed_at IS NOT NULL AS removed FROM launcher_builds WHERE id = $1', [id])).rows[0];

  beforeEach(async () => {
    await db.query('DELETE FROM jobs'); await db.query('DELETE FROM launcher_builds');
    ({ endpoint, project, instance } = await pack());
  });

  it('prepares one installer per platform and instance, after those asked by hand', async () => {
    const other = await pack();
    await build('windows', null, true); await build('windows', OLD, false); await build('linux', OLD, true);
    await build('macos-arm64', OLD, false, { in: other });
    expect(await refresh.refreshOutdatedBuilds(NOW)).toBe(3);
    expect((await waiting()).map(b => [b.target_os, b.instance_id, b.automatic, b.priority])).toEqual([
      ['linux', instance, true, -1], ['macos-arm64', other.instance, true, -1], ['windows', instance, true, -1]]);
    expect(await refresh.refreshOutdatedBuilds(NOW)).toBe(0);
  });

  it('replaces the old installers only once the new one is ready, and keeps the sharing', async () => {
    const shared = await build('windows', OLD, true), spare = await build('windows', null, false), linux = await build('linux', OLD, true);
    await refresh.refreshOutdatedBuilds(NOW);
    const next = (await waiting()).find(b => b.target_os === 'windows');
    expect(await state(shared.id)).toEqual({ shared: true, removed: false });
    await finish(next.id);
    expect(await state(next.id)).toEqual({ shared: true, removed: false });
    for (const old of [shared, spare]) {
      expect(await state(old.id)).toEqual({ shared: false, removed: true });
      expect(fs.existsSync(old.file) || fs.existsSync(old.file + '.update.json')).toBe(false);
    }
    expect(await state(linux.id)).toEqual({ shared: true, removed: false });
    expect(await refresh.refreshOutdatedBuilds(NOW)).toBe(0);
  });

  it('does not share what was not shared', async () => {
    const old = await build('linux', OLD, false);
    await refresh.refreshOutdatedBuilds(NOW);
    const [next] = await waiting();
    await finish(next.id);
    expect(await state(next.id)).toEqual({ shared: false, removed: false });
    expect((await state(old.id)).removed).toBe(true);
  });

  it('leaves current and removed installers alone', async () => {
    await build('windows', NOW, true); await build('windows', OLD, false);
    const removed = await build('linux', OLD, false);
    await db.query('UPDATE launcher_builds SET removed_at = NOW() WHERE id = $1', [removed.id]);
    expect(await refresh.refreshOutdatedBuilds(NOW)).toBe(0);
  });

  it('never replaces anything with an installer made by hand', async () => {
    const old = await build('windows', OLD, true), mine = await build('windows', NOW, false);
    await refresh.replaceOlderBuilds(mine.id);
    expect(await state(old.id)).toEqual({ shared: true, removed: false });
  });

  it('keeps the old installer after a failure and stops after three', async () => {
    const old = await build('windows', OLD, true);
    await build('windows', NOW, false, { status: 'failed', automatic: true, ago: '1 minute' });
    expect(await refresh.refreshOutdatedBuilds(NOW)).toBe(0);
    await db.query(`UPDATE launcher_builds SET completed_at = NOW() - INTERVAL '1 hour' WHERE status = 'failed'`);
    expect(await refresh.refreshOutdatedBuilds(NOW)).toBe(1);
    await db.query(`UPDATE launcher_builds SET status = 'failed', revision = $1, completed_at = NOW() - INTERVAL '1 hour' WHERE status = 'pending'`, [NOW]);
    await build('windows', NOW, false, { status: 'failed', automatic: true });
    expect(await refresh.refreshOutdatedBuilds(NOW)).toBe(0);
    expect(await state(old.id)).toEqual({ shared: true, removed: false });
    expect(await refresh.refreshOutdatedBuilds('c'.repeat(40))).toBe(1);
  });

  it('turns an old .msi into the current kind of installer', async () => {
    const old = await build('windows', null, true, { format: 'installer' });
    await refresh.refreshOutdatedBuilds(NOW);
    const [next] = await waiting();
    expect(next.artifact_format).toBe('native');
    await finish(next.id);
    expect((await state(old.id)).removed).toBe(true);
    expect((await state(next.id)).shared).toBe(true);
  });
});
