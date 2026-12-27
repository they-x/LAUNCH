import { chromium } from 'playwright'; import { randomUUID } from 'node:crypto';
const U = 'http://localhost:8080', S = process.env.SHOTS;
const b = await chromium.launch({ executablePath: process.env.B }); const c = await b.newContext({ viewport: { width: 1440, height: 1100 }, locale: 'fr-FR' });
const r = await c.request.post('http://localhost:8081' + process.env.PATHX, { data: { id: randomUUID(), player: 'Steve', exitCode: 1, log: 'java.lang.OutOfMemoryError\n' + 'ligne\n'.repeat(80) } }); console.log('envoi', r.status());
const p = await c.newPage(); p.setDefaultTimeout(8000);
await c.request.post(U + '/api/auth/login', { data: { username: 'repetition', password: 'RehearsalOnly1', cookieOnly: true }, headers: { origin: U } });
await p.goto(U + '/packs/orange-flavored/joueurs'); await p.getByText('Steve').first().waitFor(); await p.getByText('Steve').first().click(); await p.getByText('OutOfMemoryError').first().waitFor(); await p.screenshot({ path: S + '/journal.png' }); console.log('journal lu');
await b.close();
