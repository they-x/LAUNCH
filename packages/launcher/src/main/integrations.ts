import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { IntegrationKeySchema, IntegrationsAnswerSchema, PartHashSchema, ProgressPageSchema, ProgressPagesSchema, type IntegrationsAnswer, type ProgressPage } from '@packpanel/protocol/integrations';

const secretSchema = z.object({ secret: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });
/** `address` leads to the icons, which the window loads itself. */
export type IntegrationsView = IntegrationsAnswer & { offline: boolean; address: string };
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
        const response = await this.request();
        // An older panel has no integrations.
        const answer = response.status === 404 ? { integrations: [] } : response.ok ? IntegrationsAnswerSchema.parse(await response.json()) : null;
        if (answer) {
          this.store.write('integrations-last.json', JSON.stringify(answer));
          this.forget(answer);
          return { ...answer, offline: false, address: this.url.href };
        }
      } catch { /* The last known progress is shown below. */ }
    }
    try { return { ...IntegrationsAnswerSchema.parse(JSON.parse(this.store.read('integrations-last.json'))), offline: true, address: this.url.href }; }
    catch { return { integrations: [], offline: true, address: this.url.href }; }
  }

  /** One map, as this player knows it. The last one read stays available offline. */
  async page(key: unknown, part: unknown): Promise<ProgressPage | null> {
    const hash = PartHashSchema.parse(part);
    const path = `/${IntegrationKeySchema.parse(key)}/parts/${hash}`;
    if (this.supported) {
      try {
        const response = await this.request(path);
        if (response.ok) {
          const page = ProgressPageSchema.parse(await response.json());
          this.store.write('integrations-pages.json', JSON.stringify({ ...this.pages(), [hash]: page }));
          return page;
        }
      } catch { /* The last known page is shown below. */ }
    }
    return this.pages()[hash] ?? null;
  }

  private request(path = '') {
    return fetch(this.url.href + path, { headers: { Authorization: `Bearer ${this.secret()}` }, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(5000) });
  }

  private pages(): Record<string, ProgressPage> {
    try { return ProgressPagesSchema.parse(JSON.parse(this.store.read('integrations-pages.json'))); } catch { return {}; }
  }

  /** Pages of an older catalog are useless. */
  private forget({ integrations }: IntegrationsAnswer) {
    const current = new Set(integrations.flatMap(one => one.catalog.groups.map(group => group.page)));
    const pages = Object.entries(this.pages());
    const kept = pages.filter(([hash]) => current.has(hash));
    if (kept.length < pages.length) this.store.write('integrations-pages.json', JSON.stringify(Object.fromEntries(kept)));
  }
}
