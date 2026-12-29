import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GameMaps, shrinkPixels } from '../src/main/game-map';

let game: string;
const world = 'server-example-1-world-2', dim = 'dim-minecraft_the_nether-0cfdb0a0', surface = 'surface-50';
beforeEach(() => {
  game = fs.mkdtempSync(path.join(os.tmpdir(), 'game-map-'));
  const directory = path.join(game, 'diorama', world, dim, surface);
  fs.mkdirSync(directory, { recursive: true });
  const pixels = Buffer.alloc(512 * 512 * 4 + 100, 0); pixels.fill(200, 0, 512 * 512 * 4);
  fs.writeFileSync(path.join(directory, '-1_2.omt'), Buffer.concat([Buffer.from('OMT1'), Buffer.from([0, 0, 2, 0]), deflateSync(pixels)]));
  fs.writeFileSync(path.join(directory, '0_0.omt'), 'broken');
  fs.mkdirSync(path.join(game, 'launch'));
  fs.writeFileSync(path.join(game, 'launch', 'place.json'), JSON.stringify({ dimension: 'minecraft:the_nether', x: 127, y: 0, z: 0, marks: [{ name: 'Home', color: '#ff0000', x: 0, y: 64, z: 0 }] }));
});
afterEach(() => fs.rmSync(game, { recursive: true, force: true }));

describe('Game map', () => {
  it('lists the maps of the last world and places the player', async () => {
    const [map] = await new GameMaps(() => game).list();
    expect(map).toMatchObject({ id: `${world}/${dim}/${surface}`, name: 'Nether', tiles: ['-1_2', '0_0'], marks: [{ name: 'Home', color: '#ff0000' }] });
    expect(map.player!.u).toBeCloseTo(127.5 / 128);
    expect(map.marks[0].v).toBeCloseTo((.5 * Math.sin(50 * Math.PI / 180) - 64 * Math.cos(50 * Math.PI / 180)) / 128);
  });
  it('reads a tile, and nothing outside the map folder or from a broken file', async () => {
    const maps = new GameMaps(() => game), map = `${world}/${dim}/${surface}`;
    const tile = await maps.tile({ map, u: -1, v: 2, shrink: 2 });
    expect(tile).toHaveLength(128 * 128 * 4);
    expect([...tile!.slice(0, 4)]).toEqual([200, 200, 200, 200]);
    expect(await maps.tile({ map, u: 0, v: 0, shrink: 0 })).toBeNull();
    expect(await maps.tile({ map: `${world}/../${surface}`, u: -1, v: 2, shrink: 0 })).toBeNull();
  });
  it('is empty before the first game', async () => {
    expect(await new GameMaps(() => path.join(game, 'nowhere')).list()).toEqual([]);
  });
  it('keeps the colour of a half transparent square', () => {
    const pixels = new Uint8Array(512 * 512 * 4); pixels.set([100, 50, 20, 255]);
    expect([...shrinkPixels(pixels, 1).slice(0, 4)]).toEqual([100, 50, 20, 63]);
  });
});
