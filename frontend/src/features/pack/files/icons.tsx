import { Blocks, Braces, FileArchive, FileCode2, FileImage, FileMusic, FileText, File as Plain, Folder } from 'lucide-react';
import type { Icon } from '@/components/ui';

export const extension = (name: string) => name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '';
const IMAGES = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico']);
const ARCHIVES = new Set(['zip', 'mrpack']);
const BINARY = new Set(['jar', 'zip', 'mrpack', 'rar', '7z', 'gz', 'tar', 'xz', 'ogg', 'mp3', 'wav', 'mp4', 'webm', 'dat', 'dat_old', 'mca', 'nbt', 'schem', 'schematic', 'class', 'exe', 'dll', 'so', 'dylib', 'ttf', 'otf', 'woff', 'woff2', 'pdf', 'db', 'sqlite', 'bin', 'disabled', 'litematic', 'blend', 'psd']);
const TEXT_LIMIT = 2 * 1024 * 1024;

export const isImage = (name: string) => IMAGES.has(extension(name));
export const isArchive = (name: string) => ARCHIVES.has(extension(name));
export const isEditable = (entry: { name: string; size: number }) => !isImage(entry.name) && !BINARY.has(extension(entry.name)) && entry.size <= TEXT_LIMIT;

const ICONS: Record<string, Icon> = { jar: Blocks, zip: FileArchive, mrpack: FileArchive, rar: FileArchive, '7z': FileArchive, json: Braces, json5: Braces, js: FileCode2, ts: FileCode2, zs: FileCode2, toml: FileText, ogg: FileMusic, mp3: FileMusic, wav: FileMusic };
export function EntryIcon({ entry, size = 19 }: { entry: { name: string; isDir: boolean }; size?: number }) {
  const Glyph = entry.isDir ? Folder : isImage(entry.name) ? FileImage : ICONS[extension(entry.name)] ?? Plain;
  return <Glyph size={size} strokeWidth={1.7} className={entry.isDir ? 'fill-current/15' : 'text-muted'} />;
}
