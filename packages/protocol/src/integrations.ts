import { z } from 'zod';

/** LAUNCH integrations, version 1. A game server reports the progress of its players, their launcher shows it. See docs/INTEGRATIONS.md. */
export const INTEGRATION_PROTOCOL = 1;

/** One text, or one per language: { "en": "…", "fr": "…" }. */
const text = z.string().trim().min(1).max(200);
export const IntegrationTextSchema = z.union([text, z.record(z.string().regex(/^[a-z]{2}$/), text).refine(value => Object.keys(value).length > 0)]);
export type IntegrationText = z.infer<typeof IntegrationTextSchema>;

export const IntegrationKeySchema = z.string().regex(/^[a-z0-9-]{1,32}$/);
/** SHA-256 of the secret kept by one launcher. Knowing it does not let anyone read the progress. */
export const ReaderHashSchema = z.string().regex(/^[a-f0-9]{64}$/);
const id = z.string().regex(/^[A-Za-z0-9_.:-]{1,64}$/);
const count = z.number().int().nonnegative().max(1_000_000);
const step = z.object({ title: IntegrationTextSchema, group: id.optional() });

/** What everyone may see, even before a first game: the groups of steps and how many there are. */
export const ProgressCatalogSchema = z.object({
  protocol: z.literal(INTEGRATION_PROTOCOL),
  title: IntegrationTextSchema,
  groups: z.array(z.object({ id, title: IntegrationTextSchema, section: IntegrationTextSchema.optional(), total: count })).max(500)
});
export type ProgressCatalog = z.infer<typeof ProgressCatalogSchema>;

const progress = {
  name: z.string().trim().min(1).max(32),
  done: z.record(id, count).refine(value => Object.keys(value).length <= 500),
  next: z.array(step).max(12).default([]),
  recent: z.array(step.extend({ at: z.string().datetime() })).max(12).default([])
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
