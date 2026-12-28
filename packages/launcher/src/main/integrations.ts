import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { IntegrationsAnswerSchema, type IntegrationsAnswer } from '@packpanel/protocol/integrations';

const secretSchema = z.object({ secret: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });
export type IntegrationsView = IntegrationsAnswer & { offline: boolean };
interface Store { read: (name: string) => string; write: (name: string, content: string) => void }

/**
 * Progress reported by the pack's server. The launcher keeps a random secret and gives only its hash to the game,
 * which passes it on to the server. Only the holder of the secret can then read that player's progress.
 */
export class Integrations {
  private readonly url: URL;

  constructor(instance: { id: string; manifestUrl: string }, private readonly store: Store) {
    this.url = new URL(`../player-services/${instance.id}/integrations`, instance.manifestUrl);
  }

  private secret() {
    try { return secretSchema.parse(JSON.parse(this.store.read('integrations.json'))).secret; }
    catch {
      const secret = randomBytes(32).toString('base64url');
      this.store.write('integrations.json', JSON.stringify({ secret }));
      return secret;
    }
  }

  private get supported() { return this.url.protocol === 'https:' && !this.url.username && !this.url.password; }

  /** Given to Java. The game reads it as a system property. */
  javaArguments() {
    return this.supported ? [`-Dlaunch.reader=${createHash('sha256').update(this.secret()).digest('hex')}`] : [];
  }

  async load(): Promise<IntegrationsView> {
    if (this.supported) {
      try {
        const response = await fetch(this.url.href, {
          headers: { Authorization: `Bearer ${this.secret()}` }, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(5000)
        });
        // An older panel has no integrations.
        const answer = response.status === 404 ? { integrations: [] } : response.ok ? IntegrationsAnswerSchema.parse(await response.json()) : null;
        if (answer) {
          this.store.write('integrations-last.json', JSON.stringify(answer));
          return { ...answer, offline: false };
        }
      } catch { /* The last known progress is shown below. */ }
    }
    try { return { ...IntegrationsAnswerSchema.parse(JSON.parse(this.store.read('integrations-last.json'))), offline: true }; }
    catch { return { integrations: [], offline: true }; }
  }
}
