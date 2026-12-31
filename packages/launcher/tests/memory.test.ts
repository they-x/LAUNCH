import { describe, expect, it } from 'vitest';
import { planMemory } from '../src/main/memory';

describe('Memory plan', () => {
  // Totals as reported by the system, a little under the nominal size.
  it.each([
    [32600, 4096, 6144, false],
    [16281, 4096, 6144, false],
    [12200, 4096, 4608, false],
    [8089, 4096, 3456, true],
    [32600, 8192, 10240, false],
    [16281, 8192, 8192, false],
    [16281, 12288, 8832, true],
    [16281, 3072, 3072, false],
    [8089, 3072, 3072, false],
    [8089, 6144, 3456, true],
    [6040, 4096, 1408, true],
    [3900, 4096, 1024, true]
  ])('with %i MB in the computer and %i MB asked for, allocates %i MB', (total, recommended, automaticMb, insufficient) => {
    expect(planMemory(recommended, total)).toMatchObject({ automaticMb, insufficient });
  });
  it('falls back to 4 GB without a recommendation, and less on a small computer without blaming the pack', () => {
    expect(planMemory(undefined, 32600)).toMatchObject({ automaticMb: 4096, insufficient: false });
    expect(planMemory(undefined, 8089)).toMatchObject({ automaticMb: 3456, insufficient: false });
  });
  it('keeps every amount within what the launcher accepts', () => {
    expect(planMemory(512, 32600).automaticMb).toBe(1024);
    expect(planMemory(200000, 512000)).toMatchObject({ safeMb: 65536, automaticMb: 65536 });
  });
});
