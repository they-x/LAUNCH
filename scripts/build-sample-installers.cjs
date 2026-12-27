/*
 * Builds the installers of an imaginary pack, without a database, to test them on each system.
 *   node scripts/build-sample-installers.cjs OUTPUT [windows,linux,macos,macos-arm64] [ART_FOLDER]
 * ART_FOLDER may hold icon, logo and background files. Run it in the worker image, which has the packaging tools.
 */
const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { ZipArchive } = require('archiver');
const build = path.resolve(__dirname, '../backend/dist/build');
const { appendDesktopRuntime } = require(path.join(build, 'desktop-package.js'));
const { appIcon } = require(path.join(build, 'artwork.js'));
const { buildPlayerPackage, playerExtensions } = require(path.join(build, 'player-package.js'));

const [output, platforms = 'windows,linux,macos-arm64', artFolder] = process.argv.slice(2);
const image = name => artFolder && fs.existsSync(path.join(artFolder, name)) ? fs.readFileSync(path.join(artFolder, name)) : undefined;
const art = { accent: process.env.SAMPLE_ACCENT || '#c026f0', icon: image('icon'), logo: image('logo'), background: image('background') };
const id = process.env.SAMPLE_ID || '11111111-2222-4333-8444-555555555555';
const slug = process.env.SAMPLE_SLUG || 'sample';
const title = process.env.SAMPLE_TITLE || 'Échantillon : Rock & Lave';
const version = process.env.SAMPLE_VERSION || '1.0.7';
const files = process.env.SAMPLE_FILES_URL || 'http://127.0.0.1:9';

(async () => {
  fs.mkdirSync(output, { recursive: true });
  for (const platform of platforms.split(',')) {
    const zip = path.join(output, `${platform}.zip`);
    const archive = new ZipArchive({ store: true });
    const written = pipeline(archive, fs.createWriteStream(zip));
    const target = platform.startsWith('macos') ? 'macos' : platform;
    await appendDesktopRuntime(archive, target, {
      formatVersion: 2, launcherId: '99999999-2222-4333-8444-555555555555', name: title, slug, template: 'community',
      branding: { title, accentColor: art.accent }, auth: { microsoft: false, offline: true },
      instances: [{ id, slug, name: title, manifestUrl: `${files}/${slug}/packpanel.json`, isDefault: true }]
    }, new AbortController().signal, undefined, platform === 'macos-arm64' ? 'arm64' : 'x64', await appIcon(art));
    await archive.finalize();
    await written;
    const file = path.join(output, `launcher-${platform}${playerExtensions[platform]}`);
    await buildPlayerPackage(zip, file, target, { id, slug, title, version }, art);
    fs.rmSync(zip);
    console.log(file, fs.statSync(file).size);
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
