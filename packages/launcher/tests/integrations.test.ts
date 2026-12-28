import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Integrations } from '../src/main/integrations';

const id = '22222222-2222-4222-8222-222222222222';
const answer = { integrations: [{
  key: 'quests', catalog: { protocol: 1, title: { en: 'Quests', fr: 'Quêtes' }, groups: [{ id: 'A1', title: 'First steps', total: 4 }] },
  players: [{ name: 'Alex', done: { A1: 2 }, next: [{ title: 'Mine iron', group: 'A1' }], recent: [], updatedAt: '2026-12-28T12:00:00+00:00' }]
}] };
let files: Map<string, string>;
const open = (manifestUrl = 'https://cdn.example.test/pack/packpanel.json') => new Integrations({ id, manifestUrl }, {
  read: name => files.get(name) ?? '', write: (name, content) => { files.set(name, content); }
});
beforeEach(() => { files = new Map(); });
afterEach(() => vi.unstubAllGlobals());

describe('Pack integrations', () => {
  it('gives the game the hash of the secret it reads with, and keeps the same one', async () => {
    const request = vi.fn(async (_url: string, _options: RequestInit) => Response.json(answer));
    vi.stubGlobal('fetch', request);
    const [argument] = open().javaArguments();
    expect(await open().load()).toEqual({ ...answer, offline: false });
    const [url, options] = request.mock.calls[0];
    expect(url).toBe(`https://cdn.example.test/player-services/${id}/integrations`);
    const secret = (options.headers as Record<string, string>).Authorization.replace('Bearer ', '');
    expect(argument).toBe(`-Dlaunch.reader=${createHash('sha256').update(secret).digest('hex')}`);
    expect(argument).not.toContain(secret);
    expect(open().javaArguments()).toEqual([argument]);
  });

  it('shows the last progress offline and nothing with an older panel', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json(answer)).mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(Response.json({ integrations: [{ key: 'quests' }] })).mockResolvedValueOnce(new Response(null, { status: 404 })));
    await open().load();
    expect(await open().load()).toEqual({ ...answer, offline: true });
    expect(await open().load()).toEqual({ ...answer, offline: true });
    expect(await open().load()).toEqual({ integrations: [], offline: false });
  });

  it('never sends the secret without HTTPS', async () => {
    const request = vi.fn();
    vi.stubGlobal('fetch', request);
    const plain = open('http://cdn.example.test/pack/packpanel.json');
    expect(plain.javaArguments()).toEqual([]);
    expect(await plain.load()).toEqual({ integrations: [], offline: true });
    expect(request).not.toHaveBeenCalled();
  });
});
