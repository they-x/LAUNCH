import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { appIcon, setupPanel, steamArt, toIcns, toIco } from '../src/build/artwork';
import { finderLayout } from '../src/build/dmg-layout';
import { fileTitle } from '../src/build/player-package';

const art = { accent: '#c026f0' };

describe('installer pictures', () => {
  it('draws an icon for a pack without any image', async () => {
    const icon = await appIcon(art);
    expect(await sharp(icon).metadata()).toMatchObject({ width: 1024, height: 1024, hasAlpha: true });
    const ico = await toIco(icon);
    expect([ico.readUInt16LE(0), ico.readUInt16LE(2)]).toEqual([0, 1]);
    // Every image announced by the header lies inside the file.
    for (let index = 0; index < ico.readUInt16LE(4); index++) {
      const entry = 6 + index * 16;
      expect(ico.readUInt32LE(entry + 8) + ico.readUInt32LE(entry + 12)).toBeLessThanOrEqual(ico.length);
    }
    const icns = await toIcns(icon);
    expect(icns.toString('latin1', 0, 4)).toBe('icns');
    expect(icns.readUInt32BE(4)).toBe(icns.length);
  });

  it('accepts a picture of a single pixel', async () => {
    const pixel = await sharp({ create: { width: 1, height: 1, channels: 4, background: { r: 200, g: 0, b: 0, alpha: .5 } } }).png().toBuffer();
    for (const pack of [{ ...art, icon: pixel }, { ...art, logo: pixel }]) {
      expect(await sharp(await appIcon(pack)).metadata()).toMatchObject({ width: 1024, height: 1024 });
      await steamArt(pack);
    }
  });

  it('gives the setup window a bitmap of the expected size', async () => {
    const panel = await setupPanel(art, 1);
    expect(panel.toString('latin1', 0, 2)).toBe('BM');
    expect([panel.readInt32LE(18), Math.abs(panel.readInt32LE(22))]).toEqual([260, 420]);
  });

  it('prepares the five pictures of a Steam library', async () => {
    const pictures = await steamArt(art);
    const sizes = Object.fromEntries(await Promise.all(Object.entries(pictures).map(async ([name, data]) => {
      const { width, height } = await sharp(data).metadata();
      return [name, `${width}x${height}`];
    })));
    expect(sizes).toMatchObject({ 'cover.jpg': '600x900', 'banner.jpg': '920x430', 'hero.jpg': '1920x620', 'icon.png': '256x256' });
    expect(pictures['logo.png']).toBeDefined();
  });
});

describe('installer names', () => {
  it('keeps titles usable as file names', () => {
    expect(fileTitle('Goobert: The Survival')).toBe('Goobert The Survival');
    expect(fileTitle('a/b\\c*?"<>|. ')).toBe('a b c');
    expect(fileTitle('::')).toBe('Launcher');
  });

  it('writes a Finder layout', () => {
    const layout = finderLayout('Goobert', 'Goobert.app');
    expect(layout.toString('latin1', 4, 8)).toBe('Bud1');
  });
});
