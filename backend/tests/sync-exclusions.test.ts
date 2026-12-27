import { describe, it, expect } from 'vitest';
import { buildMineLaunchedManifest } from '../src/storage/manifest';

describe('Legacy player preferences', () => {
  it('omits excluded files and folder descendants without allowing cleanup to delete them', () => {
    const files = ['options.txt', 'config/ftbultimine-client.snbt', 'config/jei/bookmarks.ini', 'config/recipes.json', 'mods/required.jar']
      .map(relativePath => ({ relativePath, sha1: 'a'.repeat(40), isDir: false }));
    const manifest = buildMineLaunchedManifest(files, 'pack', 'r0001', 'https://files.example.com', ['mods', 'config'],
      ['options.txt', 'config/ftbultimine-client.snbt', 'config/jei/']);
    expect(manifest.filter(entry => 'checksumSHA1' in entry && entry.checksumSHA1 !== false).map(entry => 'path' in entry && entry.path))
      .toEqual(['config/recipes.json', 'mods/required.jar']);
    expect(manifest.filter(entry => 'dirCheckUselessFiles' in entry)).toEqual([{ dirCheckUselessFiles: 'mods' }]);
  });
});
