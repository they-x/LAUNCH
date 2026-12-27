import { chromium } from 'playwright'; import fs from 'node:fs'; import { createHash } from 'node:crypto';
const U = 'http://localhost:8080', S = process.env.SHOTS;
const b = await chromium.launch({ executablePath: process.env.B }); const c = await b.newContext({ viewport: { width: 1440, height: 1100 }, locale: 'fr-FR', acceptDownloads: true });
const p = await c.newPage(); p.setDefaultTimeout(10000);
await c.request.post(U + '/api/auth/login', { data: { username: 'repetition', password: 'RehearsalOnly1', cookieOnly: true }, headers: { origin: U } });
await p.goto(U + '/packs/orange-flavored/launcher');
const t = Date.now();
await p.getByRole('button', { name: 'Préparer', exact: true }).click();
const box = p.getByRole('dialog'); await box.waitFor(); await p.waitForTimeout(300); await p.screenshot({ path: S + '/preparer.png' });
for (const input of await box.getByRole('checkbox').all()) if (!await input.isChecked()) await input.click();
await box.getByRole('button', { name: /Préparer/ }).click();
await p.waitForTimeout(4000); await p.screenshot({ path: S + '/preparation.png' });
for (let i = 0; i < 20; i++) {
  const l = await (await c.request.get(U + '/api/packs/orange-flavored/launcher')).json();
  const list = l.builds ?? []; const open = list.filter(x => ['pending', 'queued', 'running', 'building', 'preparing'].includes(x.status));
  if (!open.length) { console.log(list.slice(0, 7).map(x => [x.platform, x.version, x.status, x.available, x.shared, x.bytes ?? x.size, x.error].join(' ')).join('\n')); break; }
  await p.waitForTimeout(2500);
}
console.log('elapsed', Date.now() - t); await p.waitForTimeout(600); await p.screenshot({ path: S + '/installeurs.png', fullPage: true });
await b.close();
