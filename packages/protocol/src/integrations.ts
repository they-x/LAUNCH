import { z } from 'zod';

/** LAUNCH integrations, version 1. A game server reports the progress of its players, their launcher shows it. See docs/INTEGRATIONS.md. */
export const INTEGRATION_PROTOCOL = 1;

/** Texts may hold Minecraft colour codes: §a, §l, §r, and §#rrggbb for any colour. */
const line = (max: number) => z.string().trim().min(1).max(max);
const translated = (max: number) => z.union([line(max), z.record(z.string().regex(/^[a-z]{2}$/), line(max)).refine(value => Object.keys(value).length > 0)]);
/** One text, or one per language: { "en": "…", "fr": "…" }. */
export const IntegrationTextSchema = translated(300);
export type IntegrationText = z.infer<typeof IntegrationTextSchema>;

export const IntegrationKeySchema = z.string().regex(/^[a-z0-9-]{1,32}$/);
const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
/** SHA-256 of the secret kept by one launcher. Knowing it does not let anyone read the progress. */
export const ReaderHashSchema = sha256;
export const PartHashSchema = sha256;
const id = z.string().regex(/^[A-Za-z0-9_.:-]{1,64}$/);
const count = z.number().int().nonnegative().max(1_000_000);
/** Position in the picture of the catalog, line by line. */
const icon = z.number().int().nonnegative().max(65_535);

/** What everyone may see, even before a first game: the groups of steps and how many there are. */
export const ProgressCatalogSchema = z.object({
  protocol: z.literal(INTEGRATION_PROTOCOL),
  title: IntegrationTextSchema,
  /** One PNG or WebP picture holding every icon in squares of the same size. */
  icons: z.object({ part: PartHashSchema, size: z.number().int().min(8).max(256), columns: z.number().int().min(1).max(512) }).optional(),
  /** Parts shown by some steps, public like the icons. */
  pictures: z.array(PartHashSchema).max(4000).optional(),
  groups: z.array(z.object({
    id, title: IntegrationTextSchema, section: IntegrationTextSchema.optional(), total: count, icon: icon.optional(),
    /** The map of the group, a part sent separately. */
    page: PartHashSchema.optional(),
    /** Kept from players who have not discovered it: only a report can show it. */
    secret: z.boolean().optional()
  })).max(500)
});
export type ProgressCatalog = z.infer<typeof ProgressCatalogSchema>;

export const STEP_SHAPES = ['circle', 'square', 'rsquare', 'diamond', 'hexagon', 'pentagon', 'octagon', 'gear', 'heart', 'none'] as const;
const place = z.number().min(-10_000).max(10_000);
export const ProgressPageSchema = z.object({
  protocol: z.literal(INTEGRATION_PROTOCOL),
  steps: z.array(z.object({
    id, title: IntegrationTextSchema, subtitle: IntegrationTextSchema.optional(), text: z.array(translated(2000)).max(60).default([]),
    /** One of the pictures of the catalog, shown above the text. */
    picture: PartHashSchema.optional(),
    icon: icon.optional(), x: place, y: place, size: z.number().positive().max(50).default(1), shape: z.enum(STEP_SHAPES).default('circle').catch('circle'),
    tasks: z.array(z.object({ title: IntegrationTextSchema, icon: icon.optional() })).max(60).default([]),
    /** Steps to finish first, in any group. */
    needs: z.array(id).max(200).default([]),
    /** Without lines to the steps it needs. */
    unlinked: z.boolean().optional(),
    /** Kept from players who have not discovered it: only a report can show it. */
    secret: z.boolean().optional()
  })).max(1000)
});
export type ProgressPage = z.infer<typeof ProgressPageSchema>;
/** Pages kept by a launcher, by hash. */
export const ProgressPagesSchema = z.record(PartHashSchema, ProgressPageSchema);

/** With `id`, the launcher opens the step in the map of its group. */
const step = z.object({ title: IntegrationTextSchema, group: id.optional(), id: id.optional(), icon: icon.optional() });
const ids = z.array(id).max(20_000).default([]);
const progress = {
  name: z.string().trim().min(1).max(32),
  done: z.record(id, count).refine(value => Object.keys(value).length <= 500),
  next: z.array(step).max(12).default([]),
  recent: z.array(step.extend({ at: z.string().datetime() })).max(12).default([]),
  /** Secret groups this player has discovered. */
  groups: z.array(id).max(500).default([]),
  /** Each step is named once at most. The others are locked, or unknown to the player when secret. */
  steps: z.object({ done: ids, started: ids, open: ids, locked: ids }).default({ done: [], started: [], open: [], locked: [] })
};
export const PlayerProgressSchema = z.object(progress);
export type PlayerProgress = z.infer<typeof PlayerProgressSchema>;

/** Sent by the server. A player without readers is forgotten. */
export const ProgressReportSchema = z.object({
  protocol: z.literal(INTEGRATION_PROTOCOL),
  players: z.array(z.object({ player: id, readers: z.array(ReaderHashSchema).max(8), ...progress })).min(1).max(50)
});

/** Received by the launcher. */
export const IntegrationsAnswerSchema = z.object({
  integrations: z.array(z.object({
    key: IntegrationKeySchema,
    catalog: ProgressCatalogSchema,
    players: z.array(PlayerProgressSchema.extend({ updatedAt: z.string() })).max(8)
  })).max(20)
});
export type IntegrationsAnswer = z.infer<typeof IntegrationsAnswerSchema>;

/** What one reader may see of a catalog. A finished step gives its group away. */
export function visibleCatalog(catalog: ProgressCatalog, players: { groups?: string[]; done: Record<string, number> }[]): ProgressCatalog {
  const known = new Set(players.flatMap(({ groups, done }) => [...groups ?? [], ...Object.keys(done)]));
  return { ...catalog, groups: catalog.groups.filter(one => !one.secret || known.has(one.id)).map(({ secret, ...one }) => one) };
}

/** What one reader may see of a page. */
export function visiblePage(page: ProgressPage, players: Pick<PlayerProgress, 'steps'>[]): ProgressPage {
  const known = new Set(players.flatMap(({ steps }) => [...steps.done, ...steps.started, ...steps.open, ...steps.locked]));
  const steps = page.steps.filter(one => !one.secret || known.has(one.id));
  const shown = new Set(steps.map(one => one.id));
  // A line to a hidden step would give it away.
  return { ...page, steps: steps.map(one => ({ ...one, needs: one.needs.filter(need => shown.has(need)) })) };
}
