import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('@packpanel/engine', () => ({ STANDBY_SUPPORTED: '-Dpackpanel.standby.supported=true' }));
import { Standby, standbyPossible, type Computer, type StandbyPlan } from '../src/main/standby';

const manifest = (releaseId = 'r1', jvmArgs = ['-Dpackpanel.standby.supported=true']) => ({ releaseId, updatedAt: releaseId, java: { majorVersion: 25, jvmArgs } }) as any;
const big: Computer = { platform: 'win32', totalMb: 32_000, freeMb: 20_000, onBattery: false };
class Engine extends EventEmitter { discard = vi.fn().mockResolvedValue(undefined); }

let computer: Computer, engines: Engine[], plan: StandbyPlan | undefined, start: ReturnType<typeof vi.fn>, failed: ReturnType<typeof vi.fn>, standby: Standby;
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
beforeEach(() => {
  vi.useFakeTimers();
  computer = { ...big }; engines = []; failed = vi.fn(); start = vi.fn().mockResolvedValue(undefined);
  plan = { key: 'a', manifest: manifest(), heapMb: 6144, start };
  standby = new Standby({
    engine: () => { const one = new Engine(); engines.push(one); return one as any; },
    computer: () => computer, plan: async () => plan, failed
  });
});
afterEach(() => vi.useRealTimers());

describe('Game started before the click', () => {
  it('only suits Windows computers with memory to spare', () => {
    expect(standbyPossible(big)).toBe(true);
    expect(standbyPossible({ ...big, totalMb: 8089 })).toBe(false);
    expect(standbyPossible({ ...big, platform: 'linux' })).toBe(false);
  });
  it('hands the hidden game over once, with what it has said so far', async () => {
    standby.schedule(1000); await wait(1000);
    engines[0].emit('log', 'hello'); engines[0].emit('progress', { step: 'launching' });
    const game = await standby.take('a', async () => manifest());
    expect(game).toMatchObject({ log: ['hello'], launched: true });
    expect(engines[0].discard).not.toHaveBeenCalled();
    // From now on the game belongs to the player.
    engines[0].emit('exit'); await wait(3_600_000);
    expect(failed).not.toHaveBeenCalled(); expect(engines[0].discard).not.toHaveBeenCalled();
    expect(await standby.take('a', async () => manifest())).toBeUndefined();
  });
  it('keeps the hidden game when the panel does not answer', async () => {
    standby.schedule(0); await wait(0);
    expect(await standby.take('a', async () => { throw new Error('offline'); })).toBeDefined();
  });
  it('drops it for other settings or a newer release, and waits until it is gone', async () => {
    for (const [key, release] of [['b', 'r1'], ['a', 'r2']]) {
      standby.schedule(0); await wait(0);
      const engine = engines.at(-1)!; let gone = false;
      engine.discard.mockImplementation(async () => { await new Promise(done => setTimeout(done, 500)); gone = true; });
      const taken = standby.take(key, async () => manifest(release)).then(game => ({ game, gone }));
      await wait(500);
      expect(await taken).toEqual({ game: undefined, gone: true });
    }
  });
  it('does not start without support, without free memory or on battery', async () => {
    plan!.manifest = manifest('r1', []); standby.schedule(0); await wait(0);
    plan!.manifest = manifest(); computer.freeMb = 9000; standby.schedule(0); await wait(0);
    computer = { ...big, onBattery: true }; standby.schedule(0); await wait(0);
    plan = undefined; computer = { ...big }; standby.schedule(0); await wait(0);
    expect(start).not.toHaveBeenCalled();
  });
  it('gives up quietly, and for good, if the hidden game leaves by itself', async () => {
    standby.schedule(0); await wait(0);
    engines[0].emit('log', 'broken'); engines[0].emit('crash', {});
    expect(failed).toHaveBeenCalledWith(['broken']);
    standby.schedule(0); await wait(0);
    expect(start).toHaveBeenCalledOnce();
    expect(await standby.take('a', async () => manifest())).toBeUndefined();
  });
  it('frees the memory of a game left aside, and starts again when the player is back', async () => {
    standby.schedule(0); await wait(0);
    await wait(15 * 60_000 + 30_000);
    expect(engines[0].discard).toHaveBeenCalledOnce();
    standby.woken(); await wait(3000);
    expect(start).toHaveBeenCalledTimes(2);
    computer.freeMb = 800; await wait(30_000);
    expect(engines[1].discard).toHaveBeenCalledOnce();
  });
  it('does not start once the player has pressed Play', async () => {
    let answer!: (value: StandbyPlan) => void;
    const slow = new Standby({ engine: () => new Engine() as any, computer: () => computer, failed, plan: () => new Promise(done => { answer = done; }) });
    slow.schedule(0); await wait(0);
    expect(await slow.take('a', async () => manifest())).toBeUndefined();
    answer(plan!); await wait(0);
    expect(start).not.toHaveBeenCalled();
  });
});
