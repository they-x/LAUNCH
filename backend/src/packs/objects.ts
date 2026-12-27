import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { UPLOADS_DIR } from '../config';
import { hashFile, HashResult } from '../storage/hasher';
import { storeObjectFromPath } from '../storage/cas';
import { PackError, StoredObject } from './tree';

export const TEMP_DIR = path.join(UPLOADS_DIR, 'incoming');
export const MAX_FILE_BYTES = 8 * 1024 ** 3;

export function temporaryFile(extension = ''): string {
  fs.mkdirSync(TEMP_DIR, { recursive: true, mode: 0o750 });
  return path.join(TEMP_DIR, crypto.randomUUID() + extension);
}

/** Writes a stream to a temporary file and hashes it on the way. */
export async function receiveFile(source: Readable, limit = MAX_FILE_BYTES): Promise<{ file: string; hashes: HashResult }> {
  const file = temporaryFile();
  const sha1 = crypto.createHash('sha1');
  const sha256 = crypto.createHash('sha256');
  let sizeBytes = 0;
  const meter = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      sizeBytes += chunk.length;
      if (sizeBytes > limit) { done(new PackError('Fichier trop volumineux', 413)); return; }
      sha1.update(chunk); sha256.update(chunk);
      done(null, chunk);
    }
  });
  try {
    await pipeline(source, meter, fs.createWriteStream(file, { mode: 0o640 }));
  } catch (error) {
    await fs.promises.rm(file, { force: true });
    throw error;
  }
  return { file, hashes: { sha1: sha1.digest('hex'), sha256: sha256.digest('hex'), sizeBytes } };
}

export async function storeFile(file: string, hashes?: HashResult): Promise<StoredObject> {
  try {
    const stored = await storeObjectFromPath(file, hashes ?? await hashFile(file));
    return { sha256: stored.sha256, sha1: stored.sha1, size: stored.sizeBytes };
  } finally {
    await fs.promises.rm(file, { force: true });
  }
}

export async function receiveObject(source: Readable, limit?: number): Promise<StoredObject> {
  const { file, hashes } = await receiveFile(source, limit);
  return storeFile(file, hashes);
}

/** Removes transfers interrupted by a crash or a restart. */
export async function cleanTemporaryFiles(maxAgeMs = 24 * 3600 * 1000) {
  const entries = await fs.promises.readdir(TEMP_DIR, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const file = path.join(TEMP_DIR, entry.name);
    const stat = await fs.promises.stat(file).catch(() => null);
    if (stat && Date.now() - stat.mtimeMs > maxAgeMs) await fs.promises.rm(file, { recursive: true, force: true });
  }
}
