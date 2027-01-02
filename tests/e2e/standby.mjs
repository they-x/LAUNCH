// The game started before the click, with the real launcher and a real game. Windows only.
// STANDBY_USER_DATA: an isolated user folder whose pack is installed and supports the option.
// The launcher reads its configuration from Electron's resources folder, put there by the caller.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { _electron } from 'playwright';
import electronPath from 'electron';

const user = process.env.STANDBY_USER_DATA, game = path.join(user, 'game', 'instances', process.env.STANDBY_SLUG ?? 'goobert');
const log = path.join(game, 'logs', 'latest.log'), sleep = ms => new Promise(done => setTimeout(done, ms));
const only = process.argv.slice(2);
/** The Java process started by this launcher, with its visible window if it has one. */
function java(parent) {
  const out = execFileSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "ParentProcessId=${parent}" | Where-Object Name -like 'java*' | ForEach-Object { $p = Get-Process -Id $_.ProcessId; "$($p.Id)|$($p.PriorityClass)|$([math]::Round($p.WorkingSet64/1MB))|$([math]::Round($p.PrivateMemorySize64/1MB))|$($p.MainWindowTitle)" }`], { encoding: 'utf8' }).trim();
  const [id, priority, working, committed, title] = out.split('|');
  return out ? { id: +id, priority, working: +working, committed: +committed, title } : null;
}
const alive = id => { try { process.kill(id, 0); return true; } catch { return false; } };
async function until(what, check, limit = 200_000) {
  const from = Date.now();
  for (;;) { const value = await check(); if (value) return { value, ms: Date.now() - from }; if (Date.now() - from > limit) throw new Error(`Too long: ${what}`); await sleep(100); }
}
const ready = () => fs.existsSync(log) && /Goobert pr.pare Java|client\.Home|Warm/.test(fs.readFileSync(log, 'latin1'));
async function open(again = false) {
  if (!again) fs.rmSync(log, { force: true });
  const app = await _electron.launch({ executablePath: electronPath, args: [path.resolve('packages/launcher'), `--user-data-dir=${user}`] });
  const page = await app.firstWindow(), pid = await app.evaluate(() => process.pid);
  await page.locator('#play').waitFor();
  const name = page.locator('#username');
  if (await name.inputValue() !== 'Essai_LAUNCH') { await name.fill('Essai_LAUNCH'); await name.blur(); }
  return { app, page, pid };
}
async function play(page) {
  try { await page.locator('#play').click({ timeout: 10_000 }); }
  catch (error) { console.log(await page.evaluate(() => JSON.stringify({ busy, checkingPack, applyingProgramUpdate, packStatus, status: el('status').textContent, play: el('play-label').textContent }))); throw error; }
}
async function test(name, run) {
  if (only.length && !only.includes(name)) return;
  const from = Date.now();
  await run(); console.log('ok', name, Math.round((Date.now() - from) / 1000), 's');
}

await test('click', async () => {
  const { app, page, pid } = await open();
  const hidden = await until('hidden game', () => java(pid), 60_000);
  assert.equal(hidden.value.title, '');
  const menu = await until('menu', ready); await sleep(10_000);
  const waiting = java(pid);
  console.log('hidden game after', hidden.ms, 'ms, menu', menu.ms, 'ms later', waiting);
  assert.equal(waiting.title, ''); assert.equal(waiting.priority, 'BelowNormal');
  assert.equal(await page.locator('#stop').isVisible(), false);
  const shown = Date.now(); await play(page);
  await page.locator('#play-label', { hasText: /en cours|running/i }).waitFor();
  const launcherMs = Date.now() - shown;
  const seen = await until('window', () => { const one = java(pid); return one?.title && one; }, 20_000);
  console.log('launcher says running after', launcherMs, 'ms, window seen', Date.now() - shown, 'ms', seen.value);
  assert.equal(seen.value.id, waiting.id); assert.equal(seen.value.priority, 'Normal');
  await page.locator('#stop').click();
  const stopped = await until('game closed', () => !alive(waiting.id), 60_000);
  await page.locator('#stop').waitFor({ state: 'hidden' });
  console.log('stopped in', stopped.ms, 'ms'); await app.close();
});
await test('early', async () => {
  const { app, page, pid } = await open();
  const first = (await until('hidden game', () => java(pid), 60_000)).value; await sleep(12_000);
  await play(page); await sleep(500);
  console.log('launcher says', await page.locator('#play-label').textContent());
  const seen = await until('window', () => { const one = java(pid); return one?.title && one; }, 90_000);
  console.log('asked while loading, window after', seen.ms, 'ms'); assert.equal(seen.value.id, first.id);
  await until('menu', ready); await sleep(3000);
  await page.locator('#stop').click(); await until('game closed', () => !alive(first.id), 60_000);
  await page.locator('#stop').waitFor({ state: 'hidden' }); await app.close();
});
await test('settings', async () => {
  const { app, page, pid } = await open();
  const first = (await until('hidden game', () => java(pid), 60_000)).value; await sleep(8000);
  const settings = await page.evaluate(() => window.packpanel.getSettings());
  await page.evaluate(value => window.packpanel.saveSettings(value), { ramMb: settings.ramMb, automaticMemory: settings.automaticMemory, customJvmArgs: '-Dessai=1', standby: true });
  const gone = await until('dropped', () => !alive(first.id), 20_000);
  const second = await until('started again', () => java(pid), 60_000);
  console.log('dropped in', gone.ms, 'ms, another after', second.ms, 'ms');
  await page.evaluate(value => window.packpanel.saveSettings(value), { ramMb: settings.ramMb, automaticMemory: settings.automaticMemory, customJvmArgs: '', standby: false });
  await until('dropped for good', () => !alive(second.value.id), 20_000); await sleep(25_000);
  assert.equal(java(pid), null);
  await page.evaluate(value => window.packpanel.saveSettings(value), { ramMb: settings.ramMb, automaticMemory: settings.automaticMemory, customJvmArgs: '', standby: true });
  await app.close();
});
await test('closed', async () => {
  const { app, pid } = await open();
  const first = (await until('hidden game', () => java(pid), 60_000)).value; await sleep(8000);
  await app.close();
  console.log('launcher closed, game gone in', (await until('gone', () => !alive(first.id), 20_000)).ms, 'ms');
  const other = await open(); const second = (await until('hidden game', () => java(other.pid), 60_000)).value; await until('menu', ready); await sleep(5000);
  process.kill(other.pid, 'SIGKILL');
  console.log('launcher killed, game gone in', (await until('gone', () => !alive(second.id), 20_000)).ms, 'ms');
});
await test('twice', async () => {
  const one = await open(); const first = (await until('hidden game', () => java(one.pid), 60_000)).value; await sleep(6000);
  const two = await open(true); await sleep(6000);
  console.log('second launcher open: first game', alive(first.id) ? 'kept' : 'dropped', java(two.pid) ? 'and another started' : 'and none started');
  await play(two.page);
  const seen = await until('game of the second launcher', () => java(two.pid), 60_000);
  assert.equal(alive(first.id), false);
  await until('menu', ready); await sleep(3000); await two.page.locator('#stop').click();
  await until('closed', () => !alive(seen.value.id), 60_000); await two.page.locator('#stop').waitFor({ state: 'hidden' });
  await two.app.close(); await one.app.close();
});
