import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { PackError } from './tree';
import { MAX_FILE_BYTES, TEMP_DIR } from './objects';

/**
 * Large browser uploads arrive in pieces, so a lost connection only repeats the
 * current piece. The file name is derived from its owner: nobody can continue
 * the upload of somebody else.
 */
export function partialFile(userId: string, endpointId: string, uploadId: string): string {
  if (!/^[a-f0-9-]{36}$/i.test(uploadId)) throw new PackError('Envoi invalide');
  fs.mkdirSync(TEMP_DIR, { recursive: true, mode: 0o750 });
  return path.join(TEMP_DIR, crypto.createHash('sha256').update(`${userId}:${endpointId}:${uploadId}`).digest('hex') + '.part');
}

export async function receivedBytes(file: string): Promise<number> {
  return (await fs.promises.stat(file).catch(() => null))?.size ?? 0;
}

const active = new Set<string>();

export async function appendPiece(file: string, source: Readable, offset: number, total: number): Promise<number> {
  if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(total) || offset < 0 || total < offset) throw new PackError('Envoi invalide');
  if (total > MAX_FILE_BYTES) throw new PackError('Fichier trop volumineux', 413);
  if (active.has(file)) throw new PackError('Cet envoi est déjà en cours.', 409, 'busy');
  active.add(file);
  try {
    const received = await receivedBytes(file);
    if (received < offset) throw new PackError('Une partie du fichier manque. L’envoi va reprendre.', 409, 'offset');
    if (received > offset) await fs.promises.truncate(file, offset);
    let size = offset;
    source.on('data', chunk => {
      size += chunk.length;
      if (size > total) source.destroy(new PackError('Envoi invalide'));
    });
    await pipeline(source, fs.createWriteStream(file, { flags: 'a', mode: 0o640 }));
    return size;
  } finally {
    active.delete(file);
  }
}
