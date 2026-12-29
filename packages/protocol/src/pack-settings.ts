import { z } from 'zod';

/** Settings a pack lets players change from the launcher, in `launcher-settings.json` at its root: see docs/PACK-SETTINGS.md. */
export const PACK_SETTINGS_FILE = 'launcher-settings.json';

const text = z.union([z.string().min(1).max(400), z.record(z.string().regex(/^[a-z]{2}$/), z.string().min(1).max(400)).refine(value => Object.keys(value).length > 0)]);
const id = z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/);
const safePath = (extensions: string) => z.string().max(200)
  .regex(new RegExp(`^[A-Za-z0-9_ .()+-]+(/[A-Za-z0-9_ .()+-]+)*\\.(${extensions})$`))
  .refine(value => value.split('/').every(part => !/^\.+$/.test(part) && !/[ .]$/.test(part)));
/** Only the two line formats Minecraft and its mods share: `key:value` in .txt files, `key=value` in .properties files. */
const file = safePath('txt|properties');
const key = z.string().min(1).max(200).regex(/^[^\r\n:=\s][^\r\n:=]*$/);
const line = z.string().max(400).regex(/^[^\r\n\0]*$/);
const write = z.object({ file, key, value: line.optional() }).strict();
const base = {
  id, title: text, text: text.optional(),
  read: z.object({ file, key, prefix: line.optional() }).strict(),
  write: z.array(write).min(1).max(8).optional(),
  default: line
};
const advice = z.object({
  value: line, memoryBelowMb: z.number().int().positive().optional(), memoryFromMb: z.number().int().positive().optional(),
  threadsAtMost: z.number().int().positive().optional(), threadsFrom: z.number().int().positive().optional(), cards: z.array(z.string().min(2).max(60)).max(120).optional()
}).strict();
const setting = z.discriminatedUnion('type', [
  z.object({
    ...base, type: z.literal('choice'), advice: z.array(advice).max(12).optional(),
    choices: z.array(z.object({ value: line, title: text, text: text.optional(), image: safePath('png|jpg|webp').optional(), write: z.array(write.required({ value: true })).max(8).optional() }).strict()).min(2).max(40)
  }).strict(),
  z.object({
    ...base, type: z.literal('range'), min: z.number(), max: z.number(), step: z.number().positive(),
    unit: z.enum(['', '%']).default(''), labels: z.record(z.string().max(20), text).optional()
  }).strict(),
  z.object({ ...base, type: z.literal('key') }).strict(),
  /** A nickname or a picture link, which the game applies once the player is in. `image` is the current skin, saved by the game. */
  z.object({
    ...base, type: z.literal('skin'), image: safePath('png').optional(),
    link: z.object({ title: text, url: z.string().url().max(200).startsWith('https://') }).strict().optional()
  }).strict()
]);
export const PackSettingsSchema = z.object({
  protocol: z.literal(1),
  /** What a file starts from when the game has never written it. */
  start: z.record(file, z.union([z.object({ from: file }).strict(), z.object({ text: z.string().max(4000) }).strict()])).optional(),
  sections: z.array(z.object({ id, title: text, settings: z.array(setting).min(1).max(30) }).strict()).min(1).max(12)
}).strict().superRefine((value, context) => {
  const seen = new Set<string>();
  for (const one of value.sections.flatMap(section => section.settings)) {
    if (seen.has(one.id)) context.addIssue({ code: z.ZodIssueCode.custom, message: `Setting used twice: ${one.id}` });
    seen.add(one.id);
  }
});
export type PackSettings = z.infer<typeof PackSettingsSchema>;
export type PackSetting = PackSettings['sections'][number]['settings'][number];
