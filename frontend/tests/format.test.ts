import { describe, expect, it } from 'vitest';
import { bytes, gameOf, joinPath, packUrl, parentOf, plural } from '@/lib/format';
import { memoryOf, withMemory } from '@/lib/memory';
import { slugify } from '@/lib/slug';

describe('textes', () => {
  it('compte et mesure en français', () => {
    expect(plural(0, 'fichier')).toBe('0 fichier');
    expect(plural(2, 'journal', 'journaux')).toBe('2 journaux');
    expect(bytes(1_500_000)).toBe('1,5 Mo');
    expect(bytes(999)).toBe('999 o');
  });
  it('décrit le jeu', () => {
    expect(gameOf(null)).toBe('Version de Minecraft à choisir');
    expect(gameOf({ minecraftVersion: '1.21.1', loader: 'neoforge', loaderVersion: '21.1.1' })).toBe('Minecraft 1.21.1 · NeoForge 21.1.1');
    expect(gameOf({ minecraftVersion: '1.21.1', loader: 'vanilla', loaderVersion: null })).toBe('Minecraft 1.21.1');
  });
  it('fait des adresses', () => {
    expect(slugify('  Été à la Mer ! ')).toBe('ete-a-la-mer');
    expect(packUrl('p', 'fichiers', 'a b/é')).toBe('/packs/p/fichiers?dossier=a%20b%2F%C3%A9');
    expect(parentOf('a/b/c')).toBe('a/b');
    expect(joinPath('', 'x')).toBe('x');
  });
});

describe('mémoire dans les options de Java', () => {
  it('lit toutes les unités', () => {
    expect(memoryOf('-Xms2G -Xmx4G')).toBe(4);
    expect(memoryOf('-Xmx2048m')).toBe(2);
    expect(memoryOf('-Dx=1')).toBeNull();
  });
  it('change -Xmx seulement, et garde -Xms dessous', () => {
    expect(withMemory('-Xms2G -Xmx4G -XX:+UseG1GC', 8)).toBe('-Xms2G -Xmx8G -XX:+UseG1GC');
    expect(withMemory('-Xms4G -Xmx8G', 2)).toBe('-Xms2G -Xmx2G');
    expect(withMemory('-Dx=1', 6)).toBe('-Xmx6G -Dx=1');
    expect(withMemory('-Xms8G -Xmx8G', 3.5)).toBe('-Xms3584M -Xmx3584M');
    expect(memoryOf('-Xmx3584M')).toBe(3.5);
  });
});
