import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { inflate } from 'node:zlib';
import { z } from 'zod';

const inflateAsync = promisify(inflate);
const TILE = 512, UNITS = 128;
const id = z.string().regex(/^[a-z0-9_.-]+:[a-z0-9_./-]+$/).max(200);
const spot = { x: z.number().int(), y: z.number().int(), z: z.number().int() };
const placeSchema = z.object({
  dimension: id, ...spot,
  marks: z.array(z.object({ name: z.string().max(200), color: z.string().regex(/^#[0-9a-f]{6}$/i), ...spot })).max(200).default([])
});
export const TileRequestSchema = z.object({ map: z.string().max(400), u: z.number().int(), v: z.number().int(), shrink: z.number().int().min(0).max(4) });

export interface GameMapPoint { u: number; v: number; name?: string; color?: string; x: number; z: number }
export interface GameMap {
  id: string; name: string;
  /** Tile coordinates that exist, as "u_v". */
  tiles: string[];
  player?: GameMapPoint; marks: GameMapPoint[];
}

/**
 * The map the Diorama mod draws while the player explores, read from the game folder. A tile holds 512 × 512 RGBA pixels, zlib,
 * after 8 bytes: "OMT1" and its side. One tile covers 128 units: u = x, v = z·sin(pitch) − y·cos(pitch).
 */
export class GameMaps {
  constructor(private readonly gameDirectory: () => string) {}

  private get root() { return path.join(this.gameDirectory(), 'diorama'); }

  private async folders(directory: string) {
    try { return (await fs.promises.readdir(directory, { withFileTypes: true })).filter(one => one.isDirectory()).map(one => one.name); }
    catch { return []; }
  }

  private async place() {
    try { return placeSchema.parse(JSON.parse(await fs.promises.readFile(path.join(this.gameDirectory(), 'launch', 'place.json'), 'utf8'))); }
    catch { return undefined; }
  }

  /** Every dimension of the world played last, the one where the player is first. */
  async list(): Promise<GameMap[]> {
    const worlds = await Promise.all((await this.folders(this.root)).map(async world => {
      const dimensions = (await this.folders(path.join(this.root, world))).filter(name => name.startsWith('dim-'));
      const times = await Promise.all(dimensions.map(async name => (await fs.promises.stat(path.join(this.root, world, name))).mtimeMs));
      return { world, dimensions, time: Math.max(0, ...times) };
    }));
    const last = worlds.filter(one => one.dimensions.length).sort((a, b) => b.time - a.time)[0];
    if (!last) return [];
    const place = await this.place();
    const maps = await Promise.all(last.dimensions.map(async (dimension): Promise<GameMap | undefined> => {
      const surface = (await this.folders(path.join(this.root, last.world, dimension))).find(name => /^surface-\d{1,2}$/.test(name));
      if (!surface) return;
      const tiles = (await fs.promises.readdir(path.join(this.root, last.world, dimension, surface))).flatMap(name => name.match(/^(-?\d+_-?\d+)\.omt$/)?.[1] ?? []);
      if (!tiles.length) return;
      const pitch = Number(surface.slice(8)) * Math.PI / 180;
      const point = ({ x, y, z }: { x: number; y: number; z: number }) => ({ x, z, u: (x + .5) / UNITS, v: ((z + .5) * Math.sin(pitch) - y * Math.cos(pitch)) / UNITS });
      const key = dimension.slice(4).replace(/-[0-9a-f]{8}$/, '');
      const here = place && place.dimension.replace(/[^a-z0-9.-]/g, '_') === key ? place : undefined;
      const words = key.replace(/^[^_]*_/, '').replace(/^the_/, '').split('_');
      return {
        id: [last.world, dimension, surface].join('/'), name: words.map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' '), tiles,
        player: here && point(here), marks: here?.marks.map(mark => ({ ...point(mark), name: mark.name, color: mark.color })) ?? []
      };
    }));
    const found = maps.filter((map): map is GameMap => !!map);
    return found.sort((a, b) => Number(!!b.player) - Number(!!a.player) || b.tiles.length - a.tiles.length);
  }

  /** The pixels of a tile, its side divided by 2 ^ shrink. Nothing when it is missing or unreadable. */
  async tile(request: z.infer<typeof TileRequestSchema>): Promise<Uint8Array | null> {
    const parts = request.map.split('/');
    if (parts.length !== 3 || parts.some(part => !/^[A-Za-z0-9_.-]+$/.test(part) || /^\.+$/.test(part))) return null;
    try {
      const file = path.join(this.root, ...parts, `${request.u}_${request.v}.omt`);
      if ((await fs.promises.stat(file)).size > 8_000_000) return null;
      const raw = await fs.promises.readFile(file);
      if (raw.toString('latin1', 0, 4) !== 'OMT1' || raw.readUInt32BE(4) !== TILE) return null;
      const data = await inflateAsync(raw.subarray(8), { maxOutputLength: 16_000_000 });
      return data.length < TILE * TILE * 4 ? null : shrinkPixels(data, request.shrink);
    } catch { return null; }
  }
}

/** Averages squares of pixels. Transparent ones do not darken the edges. */
export function shrinkPixels(from: Uint8Array, shrink: number): Uint8Array {
  if (!shrink) return from.slice(0, TILE * TILE * 4);
  const step = 1 << shrink, side = TILE >> shrink, to = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let j = 0; j < step; j++) for (let i = 0, at = ((y * step + j) * TILE + x * step) * 4; i < step; i++, at += 4) {
      const alpha = from[at + 3];
      r += from[at] * alpha; g += from[at + 1] * alpha; b += from[at + 2] * alpha; a += alpha;
    }
    const at = (y * side + x) * 4;
    if (a) { to[at] = r / a; to[at + 1] = g / a; to[at + 2] = b / a; to[at + 3] = a / (step * step); }
  }
  return to;
}
