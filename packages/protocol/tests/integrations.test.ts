import { describe, expect, it } from 'vitest';
import { ProgressCatalogSchema, ProgressReportSchema } from '../src/integrations';

const player = { player: 'ec68ecdc-1148-3d6a-8fc7-04eb76cd5749', name: 'Alex', readers: ['a'.repeat(64)], done: { A1: 2 } };
const report = (change = {}) => ProgressReportSchema.safeParse({ protocol: 1, players: [{ ...player, ...change }] }).success;

describe('Integration protocol', () => {
  it('accepts one text or one per language', () => {
    const catalog = (title: unknown) => ProgressCatalogSchema.safeParse({ protocol: 1, title, groups: [{ id: 'A1', title: 'Start', total: 3 }] }).success;
    expect(catalog('Quests')).toBe(true);
    expect(catalog({ en: 'Quests', fr: 'Quêtes' })).toBe(true);
    expect(catalog({})).toBe(false);
    expect(catalog({ english: 'Quests' })).toBe(false);
  });
  it('refuses other versions, unknown readers and impossible counts', () => {
    expect(report()).toBe(true);
    expect(report({ readers: [] })).toBe(true);
    expect(report({ readers: ['secret'] })).toBe(false);
    expect(report({ done: { A1: -1 } })).toBe(false);
    expect(report({ recent: [{ title: 'Iron', at: 'yesterday' }] })).toBe(false);
    expect(ProgressReportSchema.safeParse({ protocol: 2, players: [player] }).success).toBe(false);
  });
});
