import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { query } from '../../db';
import type { UserSession } from '../../auth/tokens';
import { PackError } from '../../packs/tree';

export type Need = 'read' | 'write' | 'publish';
export interface Pack {
  id: string;
  slug: string;
  name: string;
  auto_publish: boolean;
  access: { write: boolean; publish: boolean };
}

/** Finds the pack named in the URL and checks what the person may do with it. */
export async function findPack(user: Pick<UserSession, 'userId' | 'role'>, idOrSlug: string, need: Need = 'read'): Promise<Pack> {
  const { rows: [row] } = await query(
    `SELECT e.id, e.slug, e.name, e.auto_publish, COALESCE(p.can_write, FALSE) AS can_write, COALESCE(p.can_publish, FALSE) AS can_publish
     FROM endpoints e LEFT JOIN user_endpoint_permissions p ON p.endpoint_id = e.id AND p.user_id = $2
     WHERE e.id::text = $1 OR e.slug = $1`, [idOrSlug, user.userId]);
  if (!row) throw new PackError('Pack introuvable', 404);
  const access = accessOf(user.role, row);
  if (need !== 'read' && !access[need]) {
    throw new PackError(need === 'write' ? 'Tu ne peux pas modifier ce pack.' : 'Tu ne peux pas publier ce pack.', 403);
  }
  return { id: row.id, slug: row.slug, name: row.name, auto_publish: row.auto_publish, access };
}

export function accessOf(role: UserSession['role'], row: { can_write?: boolean; can_publish?: boolean }) {
  if (role === 'admin') return { write: true, publish: true };
  if (role === 'viewer') return { write: false, publish: false };
  return { write: Boolean(row.can_write), publish: Boolean(row.can_publish) };
}

export function packOf(req: FastifyRequest, need: Need = 'read') {
  return findPack(req.user!, (req.params as { id: string }).id, need);
}

export function parseInput<S extends z.ZodTypeAny>(schema: S, value: unknown): z.output<S> {
  const parsed = schema.safeParse(value ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new PackError(issue.message === 'Required' || issue.message === 'Invalid input' ? `Valeur manquante ou invalide : ${issue.path.join('.')}` : issue.message);
  }
  return parsed.data;
}
