import { describe, expect, it } from 'vitest';
import { ProgressCatalogSchema, ProgressPageSchema, ProgressReportSchema, visibleCatalog, visiblePage } from '../src/integrations';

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
  it('keeps secret groups out of the catalog until a player discovers them', () => {
    const catalog = ProgressCatalogSchema.parse({ protocol: 1, title: 'Quests', groups: [{ id: 'a', title: 'A', total: 1 }, { id: 'b', title: 'B', total: 1, secret: true }, { id: 'c', title: 'C', total: 1, secret: true }] });
    const seen = (...players: { groups?: string[]; done: Record<string, number> }[]) => visibleCatalog(catalog, players).groups;
    expect(seen().map(one => one.id)).toEqual(['a']);
    expect(seen({ groups: ['b'], done: {} }, { done: { c: 1 } }).map(one => one.id)).toEqual(['a', 'b', 'c']);
    expect(seen({ groups: ['b'], done: {} })[1]).not.toHaveProperty('secret');
  });
  it('hides secret steps and the lines leading to them until a player discovers them', () => {
    const page = ProgressPageSchema.parse({ protocol: 1, steps: [
      { id: 'a', title: 'A', x: 0, y: 0 }, { id: 'b', title: 'B', x: 1, y: 0, secret: true, needs: ['a'], shape: 'star' }, { id: 'c', title: 'C', x: 2, y: 0, needs: ['a', 'b'] }] });
    const seen = (steps: Partial<Record<'done' | 'started' | 'open' | 'locked', string[]>>[]) => visiblePage(page, steps.map(one => ({ steps: { done: [], started: [], open: [], locked: [], ...one } }))).steps.map(one => one.id + one.needs.join(''));
    expect(page.steps[1].shape).toBe('circle');
    expect(seen([])).toEqual(['a', 'ca']);
    expect(seen([{ done: ['a'] }, { locked: ['b'] }])).toEqual(['a', 'ba', 'cab']);
  });
});
