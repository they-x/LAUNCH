import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import { query, withTransaction } from '../db';
import { validateCombination, resolveJavaRequirement, LoaderType } from '../catalog';
import { PackError, cleanPath } from './tree';
import { lockWorkspace, notify, touchPack } from './workspace';
import { DEFAULT_PROTECTED, changedSettings, currentConfig, refreshPlayerManifest } from './publish';

const text = (max: number) => z.string().trim().max(max, 'Ce texte est trop long.');
export const SettingsSchema = z.object({
  name: text(128).min(1, 'Donne un nom au pack.'),
  description: text(2000),
  minecraftVersion: z.string().min(1).max(32),
  loader: z.enum(['vanilla', 'forge', 'neoforge', 'fabric', 'quilt']),
  loaderVersion: z.string().max(64).nullable(),
  /** Null lets PackPanel choose the version Minecraft needs. */
  javaVersion: z.number().int().min(8, 'Version de Java non prise en charge.').max(25, 'Version de Java non prise en charge.').nullable(),
  javaArgs: text(4000),
  serverAddress: text(255),
  serverName: text(128),
  protectedPaths: z.array(z.string().max(500)).max(500),
  optionalMods: z.array(z.string().max(500)).max(5000),
  defaultOn: z.array(z.string().max(500)).max(5000),
  cleanupRules: z.array(z.string().max(500)).max(100),
  autoPublish: z.boolean(),
  autoClean: z.boolean(),
  keepVersions: z.number().int().min(1, 'Garde au moins une version.').max(1000),
  retentionDays: z.number().int().min(0).max(3650),
  quotaBytes: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  playerBackup: z.boolean()
}).partial();
export type PackSettings = z.output<typeof SettingsSchema>;

const unique = (values: string[]) => [...new Map(values.map(value => [value.toLowerCase(), value])).values()];

/** Folders keep their trailing slash: players rely on it to tell them from files. */
export function cleanProtectedPaths(values: string[]): string[] {
  return unique(values.filter(value => value.trim()).map(value => {
    const trimmed = value.trim().replace(/\\+/g, '/');
    return cleanPath(trimmed) + (trimmed.endsWith('/') ? '/' : '');
  }));
}
const cleanPaths = (values: string[]) => unique(values.filter(value => value.trim()).map(value => cleanPath(value.trim())));

export function firstInstance(client: { query: any }, endpointId: string, lock = false) {
  return client.query(`SELECT * FROM instances WHERE endpoint_id = $1 ORDER BY created_at LIMIT 1${lock ? ' FOR UPDATE' : ''}`, [endpointId])
    .then((result: any) => result.rows[0] ?? null);
}

export async function resolveGame(minecraftVersion: string, loader: LoaderType, loaderVersion?: string | null) {
  const result = await validateCombination(minecraftVersion, loader, loaderVersion || undefined).catch(() => {
    throw new PackError('Le catalogue Minecraft ne répond pas. Réessaie dans quelques instants.', 502);
  });
  if (!result.valid) throw new PackError(result.error ?? 'Cette combinaison n’est pas compatible.');
  return { minecraftVersion, loader, loaderVersion: result.resolvedLoaderVersion ?? null, java: result.javaRequirement };
}

async function createInstance(client: PoolClient, endpointId: string, game: Awaited<ReturnType<typeof resolveGame>>) {
  const { rows: [endpoint] } = await client.query('SELECT slug, name, description FROM endpoints WHERE id = $1', [endpointId]);
  const values = [endpointId, endpoint.name, endpoint.slug, endpoint.description ?? '', game.minecraftVersion, game.loader, game.loaderVersion,
    game.java.majorVersion, game.java.jvmArgs.join(' '), JSON.stringify({ protected_paths: DEFAULT_PROTECTED, optional_mods: [], default_on: [] })];
  const insert = `INSERT INTO instances (endpoint_id, name, slug, description, minecraft_version, loader_type, loader_version, java_version, java_args, file_policies)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (slug) DO NOTHING RETURNING *`;
  let { rows: [instance] } = await client.query(insert, values);
  while (!instance) {
    values[2] = `${endpoint.slug.slice(0, 55)}-${randomUUID().slice(0, 8)}`;
    ({ rows: [instance] } = await client.query(insert, values));
  }
  return instance;
}

export async function updateSettings(endpointId: string, input: PackSettings, userId: string): Promise<void> {
  const known = await firstInstance({ query }, endpointId);
  const gameTouched = input.minecraftVersion !== undefined || input.loader !== undefined || input.loaderVersion !== undefined;
  const minecraft = input.minecraftVersion ?? known?.minecraft_version;
  const loader = (input.loader ?? known?.loader_type ?? 'vanilla') as LoaderType;
  const needsInstance = ['javaVersion', 'javaArgs', 'serverAddress', 'serverName', 'protectedPaths', 'optionalMods', 'defaultOn', 'playerBackup']
    .some(key => (input as any)[key] !== undefined);
  if (!minecraft && (gameTouched || needsInstance)) {
    throw new PackError('Choisis d’abord la version de Minecraft du pack.', 409, 'no_game');
  }
  const loaderVersion = input.loaderVersion !== undefined ? input.loaderVersion : input.loader !== undefined || input.minecraftVersion !== undefined ? null : known?.loader_version;
  const game = gameTouched ? await resolveGame(minecraft, loader, loaderVersion) : null;
  const automaticJava = input.javaVersion === null && !game ? (await resolveJavaRequirement(minecraft, loader, loaderVersion ?? undefined)).majorVersion : null;

  await withTransaction(async client => {
    const execute = client.query.bind(client) as typeof query;
    await lockWorkspace(client, endpointId);
    const before = await currentConfig(endpointId, execute);
    await client.query(
      `UPDATE endpoints SET name = COALESCE($2, name), description = COALESCE($3, description), cleanup_rules = COALESCE($4, cleanup_rules),
         auto_publish = COALESCE($5, auto_publish), auto_clean = COALESCE($6, auto_clean), min_retained_versions = COALESCE($7, min_retained_versions),
         default_retention_days = COALESCE($8, default_retention_days), quota_bytes = COALESCE($9, quota_bytes),
         auto_publish_pending = CASE WHEN $5 IS FALSE THEN FALSE ELSE auto_publish_pending END, updated_at = NOW() WHERE id = $1`,
      [endpointId, input.name ?? null, input.description ?? null, input.cleanupRules ? JSON.stringify(cleanPaths(input.cleanupRules)) : null,
        input.autoPublish ?? null, input.autoClean ?? null, input.keepVersions ?? null, input.retentionDays ?? null, input.quotaBytes ?? null]);
    let instance = await firstInstance(client, endpointId, true);
    if (!instance && game) instance = await createInstance(client, endpointId, game);
    if (instance) {
      const policies = typeof instance.file_policies === 'string' ? JSON.parse(instance.file_policies) : instance.file_policies ?? {};
      const defaultOn = input.defaultOn ? cleanPaths(input.defaultOn) : policies.default_on ?? [];
      const optional = unique([...(input.optionalMods ? cleanPaths(input.optionalMods) : policies.optional_mods ?? []), ...(input.defaultOn ? defaultOn : [])]);
      const optionalKeys = new Set(optional.map(path => path.toLowerCase()));
      const file_policies = {
        ...policies,
        protected_paths: input.protectedPaths ? cleanProtectedPaths(input.protectedPaths) : policies.protected_paths ?? [],
        optional_mods: optional,
        default_on: defaultOn.filter((path: string) => optionalKeys.has(path.toLowerCase()))
      };
      const java = input.javaVersion ?? automaticJava ?? (game && (input.javaVersion === null || game.minecraftVersion !== instance.minecraft_version || game.java.majorVersion > instance.java_version) ? game.java.majorVersion : null);
      await client.query(
        `UPDATE instances SET name = COALESCE($2, name), description = COALESCE($3, description),
           minecraft_version = $4, loader_type = $5, loader_version = $6, java_version = COALESCE($7, java_version), java_args = COALESCE($8, java_args),
           server_address = CASE WHEN $9::text IS NULL THEN server_address ELSE NULLIF($9, '') END,
           server_name = CASE WHEN $10::text IS NULL THEN server_name ELSE NULLIF($10, '') END,
           file_policies = $11, player_options_backup = COALESCE($12, player_options_backup), updated_at = NOW() WHERE id = $1`,
        [instance.id, input.name ?? null, input.description ?? null, game?.minecraftVersion ?? instance.minecraft_version,
          game?.loader ?? instance.loader_type, game ? game.loaderVersion : instance.loader_version, java, input.javaArgs ?? null,
          input.serverAddress ?? null, input.serverName ?? null, JSON.stringify(file_policies), input.playerBackup ?? null]);
    }
    if (changedSettings(before, await currentConfig(endpointId, execute)).length) await touchPack(client, endpointId, userId);
    await notify(client, 'pack', endpointId);
  });
  if (input.name !== undefined) await refreshPlayerManifest(endpointId);
}

/** Keeps "optional" and "protected" marks on files that were moved or renamed. */
export async function followMoves(endpointId: string, moves: Array<{ from: string; to: string }>, copy = false) {
  if (!moves.length) return;
  await withTransaction(async client => {
    const instance = await firstInstance(client, endpointId, true);
    if (!instance) return;
    const policies = instance.file_policies ?? {};
    const follow = (list: string[] = []) => unique(list.flatMap(entry => {
      const folder = entry.endsWith('/') ? '/' : '';
      const plain = folder ? entry.slice(0, -1) : entry;
      for (const { from, to } of moves) {
        const key = from.toLowerCase();
        if (plain.toLowerCase() === key || plain.toLowerCase().startsWith(key + '/')) {
          const moved = to + plain.slice(from.length) + folder;
          return copy ? [entry, moved] : [moved];
        }
      }
      return [entry];
    }));
    const next = { ...policies, optional_mods: follow(policies.optional_mods), default_on: follow(policies.default_on), protected_paths: copy ? policies.protected_paths ?? [] : follow(policies.protected_paths) };
    if (JSON.stringify(next) !== JSON.stringify({ ...policies, optional_mods: policies.optional_mods ?? [], default_on: policies.default_on ?? [], protected_paths: policies.protected_paths ?? [] })) {
      await client.query('UPDATE instances SET file_policies = $2 WHERE id = $1', [instance.id, JSON.stringify(next)]);
    }
  });
}
