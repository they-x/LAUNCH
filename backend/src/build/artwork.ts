import fs from 'node:fs';
import sharp from 'sharp';
import { getObjectPath } from '../storage/cas';

/** The images a pack gives its launcher. Every one is optional. */
export interface PackArt { accent: string; icon?: Buffer; logo?: Buffer; background?: Buffer }

// The LAUNCH rocket (brand/make.py): « # » is white, « r » is the flame.
const ROCKET = ['....#....', '...###...', '...#.#...', '...###...', '..#####..', '.#######.', '.#.rrr.#.', '...rrr...', '....r....'];
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };
const input = (image: Buffer) => sharp(image, { limitInputPixels: 64_000_000, density: 288 }).rotate();
const hex = (value: string) => /^#[0-9a-f]{6}$/i.test(value) ? value : '#e52222';

/** Removes the empty border. Images under 3 pixels wide or high cannot be trimmed. */
async function trimmed(image: Buffer) {
  const { width = 0, height = 0 } = await sharp(image).metadata();
  return width < 3 || height < 3 ? sharp(image) : sharp(image).trim({ threshold: 1 });
}

/** Mixes the accent with near black: 0 is black, 1 is the accent. */
export function shade(accent: string, amount: number) {
  const channels = [1, 3, 5].map(at => Math.round(10 + (parseInt(hex(accent).slice(at, at + 2), 16) - 10) * amount));
  return '#' + channels.map(value => value.toString(16).padStart(2, '0')).join('');
}

function rocket(size: number, accent: string, opacity = 1) {
  const step = size / 9;
  const dots = ROCKET.flatMap((line, y) => [...line].map((mark, x) => mark === '.' ? '' :
    `<circle cx="${(x + .5) * step}" cy="${(y + .5) * step}" r="${step * .33}" fill="${mark === 'r' ? hex(accent) : '#fff'}"/>`)).join('');
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><g opacity="${opacity}">${dots}</g></svg>`);
}

/** Images are kept by content hash. Addresses outside this panel are never fetched. */
export async function loadPackArt(project: { accent_color: string; icon_url?: string | null; logo_url?: string | null; background_url?: string | null }): Promise<PackArt> {
  const read = async (url?: string | null) => {
    const sha256 = /\/media\/([a-f0-9]{64})$/i.exec(url ?? '')?.[1];
    if (!sha256) return undefined;
    try {
      const image = await fs.promises.readFile(getObjectPath(sha256.toLowerCase()));
      // A picture that cannot be decoded must not block an installer.
      await input(image).resize(8, 8).toBuffer();
      return image;
    } catch { return undefined; }
  };
  const [icon, logo, background] = await Promise.all([read(project.icon_url), read(project.logo_url), read(project.background_url)]);
  return { accent: hex(project.accent_color), icon, logo, background };
}

/** The pack's picture behind everything else, or a glow in its colour. */
async function backdrop(art: PackArt, width: number, height: number, dim = .25): Promise<Buffer> {
  if (art.background) {
    const veil = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#08080a" opacity="${dim}"/></svg>`;
    return input(art.background).resize(width, height, { fit: 'cover' }).flatten({ background: '#0a0a0a' }).composite([{ input: Buffer.from(veil) }]).png().toBuffer();
  }
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs>
    <linearGradient id="a" x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stop-color="${shade(art.accent, .42)}"/><stop offset="1" stop-color="${shade(art.accent, .06)}"/></linearGradient>
    <radialGradient id="b" cx=".5" cy="1" r=".8"><stop offset="0" stop-color="${hex(art.accent)}" stop-opacity=".42"/><stop offset="1" stop-color="${hex(art.accent)}" stop-opacity="0"/></radialGradient></defs>
    <rect width="100%" height="100%" fill="url(#a)"/><rect width="100%" height="100%" fill="url(#b)"/></svg>`)).png().toBuffer();
}

async function rounded(image: Buffer, size: number, radius: number) {
  const mask = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${radius}"/></svg>`;
  return sharp(image).resize(size, size, { fit: 'cover' }).ensureAlpha().composite([{ input: Buffer.from(mask), blend: 'dest-in' }]).png().toBuffer();
}

/**
 * The application icon, 1024 px wide. A full picture gets rounded corners, a cut-out icon keeps its shape,
 * and a wide logo sits on the pack's background. macOS always gets a tile, with the margins of its own icons.
 */
export async function appIcon(art: PackArt, style: 'plain' | 'macos' = 'plain'): Promise<Buffer> {
  const size = style === 'macos' ? 824 : 1024;
  const radius = size * (style === 'macos' ? .225 : .18);
  const source = art.icon ?? art.logo;
  let tile: Buffer;
  if (!source) {
    const mark = Math.round(size * .72);
    tile = await rounded(await sharp(await backdrop({ accent: art.accent }, size, size)).composite([{ input: rocket(mark, art.accent), gravity: 'centre' }]).png().toBuffer(), size, radius);
  } else {
    const image = await input(source).png().toBuffer();
    const { width = 1, height = 1 } = await sharp(image).metadata();
    const square = width / height > .8 && width / height < 1.25;
    const { isOpaque } = await sharp(image).stats();
    if (square && isOpaque) tile = await rounded(image, size, radius);
    else if (square && style === 'plain') tile = await (await trimmed(image)).resize(size, size, { fit: 'contain', background: CLEAR }).png().toBuffer();
    else {
      const inner = Math.round(size * (square ? .76 : .88));
      const mark = await sharp(image).resize(inner, inner, { fit: 'contain', background: CLEAR }).png().toBuffer();
      tile = await rounded(await sharp(await backdrop(art, size, size, .15)).composite([{ input: mark, gravity: 'centre' }]).png().toBuffer(), size, radius);
    }
  }
  if (style === 'plain') return tile;
  const shadow = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect x="100" y="110" width="824" height="824" rx="${radius}" fill="#000" opacity=".32"/></svg>`;
  return sharp({ create: { width: 1024, height: 1024, channels: 4, background: CLEAR } }).composite([
    { input: await sharp(Buffer.from(shadow)).blur(10).png().toBuffer() }, { input: tile, left: 100, top: 100 }
  ]).png({ compressionLevel: 9 }).toBuffer();
}

const at = (icon: Buffer, size: number) => sharp(icon).resize(size, size, { kernel: 'lanczos3' });

/** Windows icon: classic bitmaps for small sizes, PNG for the large one. */
export async function toIco(icon: Buffer): Promise<Buffer> {
  const sizes = [16, 20, 24, 32, 40, 48, 64, 256];
  const images = await Promise.all(sizes.map(async size => {
    if (size === 256) return at(icon, size).png({ compressionLevel: 9 }).toBuffer();
    const pixels = await at(icon, size).ensureAlpha().raw().toBuffer();
    const header = Buffer.alloc(40);
    header.writeUInt32LE(40, 0); header.writeInt32LE(size, 4); header.writeInt32LE(size * 2, 8);
    header.writeUInt16LE(1, 12); header.writeUInt16LE(32, 14);
    const colors = Buffer.alloc(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const from = (y * size + x) * 4, to = ((size - 1 - y) * size + x) * 4;
      colors[to] = pixels[from + 2]; colors[to + 1] = pixels[from + 1]; colors[to + 2] = pixels[from]; colors[to + 3] = pixels[from + 3];
    }
    return Buffer.concat([header, colors, Buffer.alloc(Math.ceil(size / 32) * 4 * size)]);
  }));
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
  let offset = head.length;
  images.forEach((image, index) => {
    const entry = 6 + index * 16;
    head[entry] = head[entry + 1] = sizes[index] % 256;
    head.writeUInt16LE(1, entry + 4); head.writeUInt16LE(32, entry + 6);
    head.writeUInt32LE(image.length, entry + 8); head.writeUInt32LE(offset, entry + 12);
    offset += image.length;
  });
  return Buffer.concat([head, ...images]);
}

export async function toIcns(icon: Buffer): Promise<Buffer> {
  const types: [string, number][] = [['icp4', 16], ['icp5', 32], ['ic11', 32], ['ic12', 64], ['ic07', 128], ['ic13', 256], ['ic08', 256], ['ic14', 512], ['ic09', 512], ['ic10', 1024]];
  const parts = await Promise.all(types.map(async ([type, size]) => {
    const image = await at(icon, size).png({ compressionLevel: 9 }).toBuffer();
    const head = Buffer.alloc(8);
    head.write(type, 0, 'latin1'); head.writeUInt32BE(image.length + 8, 4);
    return Buffer.concat([head, image]);
  }));
  const body = Buffer.concat(parts);
  const head = Buffer.alloc(8);
  head.write('icns', 0, 'latin1'); head.writeUInt32BE(body.length + 8, 4);
  return Buffer.concat([head, body]);
}

/** The logo, or the icon when there is none, sized to fit a box. */
async function emblem(art: PackArt, width: number, height: number): Promise<Buffer> {
  if (art.logo) {
    const logo = await input(art.logo).png().toBuffer();
    // An opaque logo is a picture: it looks better as a rounded tile.
    if ((await sharp(logo).stats()).isOpaque) return rounded(logo, Math.min(width, height), Math.min(width, height) * .18);
    return (await trimmed(logo)).resize(width, height, { fit: 'inside' }).png().toBuffer();
  }
  return at(await appIcon(art), Math.min(width, height)).png().toBuffer();
}

/** The picture on the left of the Windows setup window, as an uncompressed bitmap: the only format NSIS draws. */
export async function setupPanel(art: PackArt, scale: number): Promise<Buffer> {
  const width = Math.round(260 * scale), height = Math.round(420 * scale);
  const { data } = await sharp(await backdrop(art, width, height, .12))
    .composite([{ input: await emblem(art, Math.round(204 * scale), Math.round(150 * scale)), gravity: 'centre' }])
    .removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const row = Math.ceil(width * 3 / 4) * 4;
  const bitmap = Buffer.alloc(54 + row * height);
  bitmap.write('BM', 0, 'latin1'); bitmap.writeUInt32LE(bitmap.length, 2); bitmap.writeUInt32LE(54, 10);
  bitmap.writeUInt32LE(40, 14); bitmap.writeInt32LE(width, 18); bitmap.writeInt32LE(height, 22);
  bitmap.writeUInt16LE(1, 26); bitmap.writeUInt16LE(24, 28);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const from = (y * width + x) * 3, to = 54 + (height - 1 - y) * row + x * 3;
    bitmap[to] = data[from + 2]; bitmap[to + 1] = data[from + 1]; bitmap[to + 2] = data[from];
  }
  return bitmap;
}

export const DMG_WINDOW = { width: 660, height: 420, icon: 116, app: [172, 236], applications: [488, 236] } as const;
/** The background of the macOS disk window, at twice its size for sharp displays. */
export async function dmgBackground(art: PackArt): Promise<Buffer> {
  const { width, height, app, applications } = DMG_WINDOW;
  // Finder writes file names in black on a picture, whatever the theme: each one gets a light plate.
  const plate = ([x, y]: readonly [number, number]) => `<rect x="${x - 84}" y="${y - 72}" width="168" height="168" rx="22" fill="#fff" opacity=".84"/>`;
  const overlay = `<svg xmlns="http://www.w3.org/2000/svg" width="${width * 2}" height="${height * 2}" viewBox="0 0 ${width} ${height}">
    ${plate(app)}${plate(applications)}
    <path d="M284 236h84m-20-20 20 20-20 20" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const mark = await emblem(art, 600, 150);
  const { width: markWidth = 0 } = await sharp(mark).metadata();
  return sharp(await backdrop(art, width * 2, height * 2, .2)).composite([
    { input: Buffer.from(overlay) }, { input: mark, left: width - Math.round(markWidth / 2), top: 72 }
  ]).removeAlpha().withMetadata({ density: 144 }).png({ compressionLevel: 9 }).toBuffer();
}

/** What Steam shows of a game added by hand: cover, banner, hero, logo and icon. */
export async function steamArt(art: PackArt): Promise<Record<string, Buffer>> {
  const picture = async (width: number, height: number, mark?: [number, number]) => sharp(await backdrop(art, width, height, mark ? .1 : 0))
    .composite(mark ? [{ input: await emblem(art, ...mark), gravity: 'centre' }] : []).jpeg({ quality: 88 }).toBuffer();
  const [cover, banner, hero, logo, icon] = await Promise.all([
    picture(600, 900, [500, 380]), picture(920, 430, [640, 290]), picture(1920, 620), emblem(art, 900, 420), appIcon(art).then(image => at(image, 256).png().toBuffer())
  ]);
  return { 'cover.jpg': cover, 'banner.jpg': banner, 'hero.jpg': hero, 'logo.png': logo, 'icon.png': icon };
}
