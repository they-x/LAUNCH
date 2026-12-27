import { DMG_WINDOW } from './artwork';

/*
 * Finder keeps the look of a disk window in a hidden .DS_Store file. Apple has no tool for it outside macOS,
 * so this writes the few records needed: window size, background picture and the place of each icon.
 */
type Plist = string | boolean | number | Buffer | { [key: string]: Plist };
/** Marks a number that must be stored as a decimal. */
const real = (value: number) => new Real(value) as unknown as number;
class Real { constructor(readonly value: number) {} }

function binaryPlist(root: Plist): Buffer {
  const objects: Buffer[] = [];
  const marker = (type: number, length: number) => length < 15 ? Buffer.from([type | length]) : Buffer.from([type | 15, 0x11, length >> 8, length & 255]);
  const add = (value: Plist): number => {
    const index = objects.push(Buffer.alloc(0)) - 1;
    if (typeof value === 'boolean') objects[index] = Buffer.from([value ? 9 : 8]);
    else if ((value as unknown) instanceof Real) { const data = Buffer.alloc(9); data[0] = 0x23; data.writeDoubleBE((value as unknown as Real).value, 1); objects[index] = data; }
    else if (typeof value === 'number') objects[index] = Buffer.from([0x11, value >> 8, value & 255]);
    else if (typeof value === 'string') objects[index] = Buffer.concat([marker(0x50, value.length), Buffer.from(value, 'latin1')]);
    else if (Buffer.isBuffer(value)) objects[index] = Buffer.concat([marker(0x40, value.length), value]);
    else {
      const entries = Object.entries(value);
      const refs = [...entries.map(([key]) => add(key)), ...entries.map(([, item]) => add(item))];
      objects[index] = Buffer.concat([marker(0xd0, entries.length), Buffer.from(refs)]);
    }
    return index;
  };
  add(root);
  let position = 8;
  const offsets = Buffer.alloc(objects.length * 2);
  objects.forEach((object, index) => { offsets.writeUInt16BE(position, index * 2); position += object.length; });
  const trailer = Buffer.alloc(32);
  trailer[6] = 2; trailer[7] = 1;
  trailer.writeUInt32BE(objects.length, 12); trailer.writeUInt32BE(position, 28);
  return Buffer.concat([Buffer.from('bplist00', 'latin1'), ...objects, offsets, trailer]);
}

const utf16 = (value: string) => Buffer.from(value, 'utf16le').swap16();

/** A classic alias record. Finder finds the picture from the volume name and the path. */
function alias(volume: string, folder: string, file: string): Buffer {
  const pascal = (value: string, size: number) => {
    const text = Buffer.from(value.normalize('NFKD').replace(/[^\x20-\x7e]/g, ''), 'latin1').subarray(0, size - 1);
    return Buffer.concat([Buffer.from([text.length]), text, Buffer.alloc(size - 1 - text.length)]);
  };
  const tag = (id: number, data: Buffer) => {
    const head = Buffer.alloc(4);
    head.writeInt16BE(id, 0); head.writeUInt16BE(data.length, 2);
    return Buffer.concat([head, data, Buffer.alloc(data.length % 2)]);
  };
  const counted = (value: string) => { const length = Buffer.alloc(2); length.writeUInt16BE(value.length, 0); return Buffer.concat([length, utf16(value)]); };
  const uint32 = (value: number) => { const data = Buffer.alloc(4); data.writeUInt32BE(value, 0); return data; };
  const body = Buffer.concat([
    Buffer.alloc(2), pascal(volume, 28), uint32(0), Buffer.from('H+', 'latin1'), Buffer.from([0, 5]), uint32(0),
    pascal(file, 64), uint32(0), uint32(0), Buffer.alloc(8), Buffer.from([255, 255, 255, 255]), uint32(0), Buffer.alloc(12),
    tag(0, Buffer.from(folder, 'latin1')), tag(14, counted(file)), tag(15, counted(volume)),
    tag(18, Buffer.from(`/${folder}/${file}`, 'utf8')), tag(19, Buffer.from(`/Volumes/${volume}`, 'utf8')), tag(-1, Buffer.alloc(0))
  ]);
  const head = Buffer.alloc(8);
  head.writeUInt16BE(body.length + 8, 4); head.writeUInt16BE(2, 6);
  return Buffer.concat([head, body]);
}

export function finderLayout(volume: string, app: string): Buffer {
  const { width, height, icon } = DMG_WINDOW;
  const record = (name: string, id: string, type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(name.length, 0);
    return Buffer.concat([length, utf16(name), Buffer.from(id + type, 'latin1'), data]);
  };
  const blob = (data: Buffer) => { const length = Buffer.alloc(4); length.writeUInt32BE(data.length, 0); return Buffer.concat([length, data]); };
  const place = ([x, y]: readonly [number, number]) => {
    const data = Buffer.alloc(16, 255);
    data.writeUInt32BE(x, 0); data.writeUInt32BE(y, 4); data.writeUInt16BE(0, 14);
    return blob(data);
  };
  const files = [{ name: app, at: DMG_WINDOW.app }, { name: 'Applications', at: DMG_WINDOW.applications }]
    .sort((a, b) => a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1);
  const records = [
    record('.', 'bwsp', 'blob', blob(binaryPlist({
      ShowStatusBar: false, ShowPathbar: false, ShowToolbar: false, ShowTabView: false, ShowSidebar: false, ContainerShowSidebar: false,
      WindowBounds: `{{240, 180}, {${width}, ${height + 28}}}`
    }))),
    record('.', 'icvp', 'blob', blob(binaryPlist({
      viewOptionsVersion: 1, backgroundType: 2, backgroundImageAlias: alias(volume, '.background', 'background.png'),
      backgroundColorRed: real(1), backgroundColorGreen: real(1), backgroundColorBlue: real(1),
      gridOffsetX: real(0), gridOffsetY: real(0), gridSpacing: real(100), arrangeBy: 'none', showIconPreview: true, showItemInfo: false,
      labelOnBottom: true, textSize: real(12), iconSize: real(icon), scrollPositionX: real(0), scrollPositionY: real(0)
    }))),
    record('.', 'vSrn', 'long', Buffer.from([0, 0, 0, 1])),
    ...files.map(file => record(file.name, 'Iloc', 'blob', place(file.at)))
  ];

  // A small "buddy" file: block 0 is the index at 2048, block 1 the tree header at 32, block 2 its only leaf at 4096.
  const output = Buffer.alloc(4 + 8192);
  const header = (offset: number) => output.subarray(4 + offset);
  output.writeUInt32BE(1, 0);
  output.write('Bud1', 4, 'latin1');
  header(4).writeUInt32BE(2048); header(8).writeUInt32BE(2048); header(12).writeUInt32BE(2048);
  [2, 0, records.length, 1, 4096].forEach((value, index) => header(32 + index * 4).writeUInt32BE(value));
  const index = header(2048);
  index.writeUInt32BE(3, 0);
  [2048 | 11, 32 | 5, 4096 | 12].forEach((value, block) => index.writeUInt32BE(value, 8 + block * 4));
  let position = 8 + 1024;
  index.writeUInt32BE(1, position); index[position + 4] = 4; index.write('DSDB', position + 5, 'latin1'); index.writeUInt32BE(1, position + 9);
  position += 13;
  for (let power = 0; power < 32; power++) {
    const free = power > 5 && power < 31 && power !== 11 && power !== 12;
    index.writeUInt32BE(free ? 1 : 0, position); position += 4;
    if (free) { index.writeUInt32BE(2 ** power, position); position += 4; }
  }
  const leaf = Buffer.concat([Buffer.from([0, 0, 0, 0, 0, 0, 0, records.length]), ...records]);
  if (leaf.length > 4096) throw new Error('Invalid disk image layout');
  leaf.copy(output, 4 + 4096);
  return output;
}
