// Run after the backend build. No network, server, credentials or player data.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { buildMineLaunchedManifest, validateMineLaunchedContract } from '../backend/dist/storage/manifest.js';

function file(relativePath, text) {
  return { relativePath, isDir: false, sha1: createHash('sha1').update(text).digest('hex') };
}

const input = [
  file('config/welcome.txt', 'See you at spawn!'),
  file('options.txt', 'music:0.5')
];
const manifest = buildMineLaunchedManifest(input, 'northstar', 'v1', 'cdn.example.com', [], ['options.txt']);
assert.equal(validateMineLaunchedContract(manifest).valid, true);
assert.deepEqual(manifest.map(entry => entry.path), ['config/', 'config/welcome.txt']);
assert.equal(manifest[1].url, 'https://cdn.example.com/northstar/releases/v1/config/welcome.txt');
assert.equal(manifest[1].checksumSHA1, input[0].sha1);
console.log(JSON.stringify(manifest, null, 2));
console.log('Verified the legacy manifest. The player’s options.txt stays out of the update.');
