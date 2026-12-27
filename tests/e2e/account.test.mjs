// Accounts, sign-in, uploads under bad conditions and large packs, through the real interface.
// Same variables as launch.test.mjs. PACKPANEL_E2E_CONNECT=1 when the panel uses the fake CONNECT of the backend tests:
// there are no local accounts then, so only the CONNECT test runs.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { chromium } from 'playwright';
import ssh2 from 'ssh2';

const URL_ = process.env.PACKPANEL_E2E_URL ?? 'http://localhost:5190';
const LOGIN = process.env.PACKPANEL_E2E_LOGIN ?? 'admin';
const PASSWORD = process.env.PACKPANEL_E2E_PASSWORD;
const tag = Date.now().toString(36);
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'launch-e2e-'));
const CONNECT = Boolean(process.env.PACKPANEL_E2E_CONNECT);
let browser, adminContext;
const packs = [];

const totp = secret => {
  const bits = [...secret.replace(/=+$/, '')].map(letter => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(letter).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g).map(byte => parseInt(byte, 2)));
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const hash = createHmac('sha1', key).update(counter).digest();
  return String((hash.readUInt32BE(hash[19] & 15) & 0x7fffffff) % 1e6).padStart(6, '0');
};
const shot = async (name, page) => { if (process.env.SHOTS) { await page.waitForTimeout(350); await page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) }); } };
const newContext = () => browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
const open = async (context, url) => { const page = await context.newPage(); page.setDefaultTimeout(10_000); await page.goto(URL_ + url); return page; };
const signIn = async (page, name, password) => { await page.getByLabel('Nom d’utilisateur').fill(name); await page.getByLabel('Mot de passe').fill(password); await page.getByRole('button', { name: 'Se connecter', exact: true }).click(); };
const call = (method, url, data) => adminContext.request.fetch(URL_ + url, { method, data, headers: { origin: URL_ } });
const newPack = async name => { const answer = await call('POST', '/api/packs', { name: `${name} ${tag}`, minecraftVersion: '1.21.1', loader: 'vanilla' }); assert.equal(answer.status(), 201, await answer.text()); const pack = await answer.json(); packs.push(pack); return pack; };
const row = (page, name) => page.locator(`[role=row][data-path$="${name}"]`).first();
const choose = async (page, files) => { const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Envoyer des fichiers' }).click()]); await chooser.setFiles(files); };

before(async () => {
  browser = await chromium.launch({ executablePath: process.env.PACKPANEL_E2E_BROWSER || undefined });
  adminContext = await newContext();
  if (CONNECT) return;
  const answer = await call('POST', '/api/auth/login', { username: LOGIN, password: PASSWORD, cookieOnly: true });
  assert.ok(answer.ok(), await answer.text());
});
after(async () => {
  for (const pack of packs) await call('DELETE', `/api/packs/${pack.id}`, { confirm: pack.slug });
  await browser?.close();
  fs.rmSync(work, { recursive: true, force: true });
});

describe('LAUNCH', { concurrency: true }, () => {
  test('password, two-step sign-in, recovery code, devices, SSH key', { skip: CONNECT }, async () => {
    const name = `perso-${tag}`;
    const initialPassword = `Test-Aa1-${randomBytes(18).toString("hex")}`;
    const user = await (await call('POST', '/api/users', { username: name, password: initialPassword, role: 'operator' })).json();
    const context = await newContext();
    const page = await open(context, '/compte');
    await signIn(page, name, initialPassword);
    await page.getByRole('heading', { name: 'Mon compte' }).waitFor();
    // Clé SSH
    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'portable', '-f', path.join(work, 'cle')]);
    await page.getByRole('button', { name: 'Ajouter une clé SSH' }).click();
    await page.getByLabel('Clé publique').fill('n’importe quoi');
    await page.getByRole('dialog').getByRole('button', { name: 'Ajouter' }).click();
    await page.getByRole('status').first().waitFor();
    await page.getByLabel('Clé publique').fill(fs.readFileSync(path.join(work, 'cle.pub'), 'utf8'));
    await page.getByRole('dialog').getByRole('button', { name: 'Ajouter' }).click();
    await page.getByText('portable').first().waitFor();
    const access = await page.evaluate(() => fetch('/api/account/sftp').then(response => response.json()));
    const listing = execFileSync('sftp', ['-q', '-i', path.join(work, 'cle'), '-o', 'IdentitiesOnly=yes', '-o', 'IdentityAgent=none', '-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=/dev/null', '-o', 'BatchMode=yes', '-b', '-', '-P', String(access.port), `${access.username}@${access.host}`], { input: 'ls\n', encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] });
    assert.match(listing, /sftp> ls/);
    await page.getByRole('button', { name: 'Supprimer la clé portable' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).click();
    await page.getByText('SHA256:').nth(1).waitFor({ state: 'detached' });
    // Mot de passe : l'autre appareil est déconnecté
    const other = await newContext();
    const second = await open(other, '/');
    await signIn(second, name, initialPassword);
    await second.getByRole('heading', { name: 'Mes packs', level: 1 }).waitFor();
    await page.reload();
    await page.getByRole('button', { name: 'Déconnecter', exact: true }).waitFor();
    await page.getByLabel('Mot de passe actuel').fill('mauvais');
    await page.getByLabel('Nouveau mot de passe').fill('DeuxiemeMot1234');
    await page.getByRole('button', { name: 'Changer le mot de passe' }).click();
    await page.getByText(/incorrect/i).first().waitFor();
    await page.getByLabel('Mot de passe actuel').fill(initialPassword);
    await page.getByRole('button', { name: 'Changer le mot de passe' }).click();
    await page.getByRole('status').filter({ hasText: 'Mot de passe changé' }).waitFor();
    await second.reload();
    await second.waitForURL(/\/login/);
    await other.close();
    // Double vérification
    await page.getByRole('button', { name: 'Activer', exact: true }).click();
    const box = page.getByRole('dialog');
    const secret = await box.locator('.select-all').innerText();
    await box.getByRole('img', { name: 'Code QR à scanner' }).waitFor();
    await shot('double-verification', page);
    await box.getByLabel('Code à six chiffres').fill(totp(secret));
    await box.getByRole('button', { name: 'Activer' }).click();
    await page.getByRole('dialog', { name: 'Codes de secours' }).waitFor();
    const recovery = await page.getByRole('dialog').locator('li').first().innerText();
    await page.getByRole('button', { name: 'C’est noté' }).click();
    await page.getByRole('button', { name: 'Désactiver' }).waitFor();
    const third = await newContext();
    const again = await open(third, '/');
    await signIn(again, name, 'DeuxiemeMot1234');
    await again.getByLabel('Code de vérification').fill('000000');
    await again.getByRole('button', { name: 'Se connecter', exact: true }).click();
    await again.getByRole('alert').waitFor();
    await again.getByLabel('Code de vérification').fill(recovery);
    await again.getByRole('button', { name: 'Se connecter', exact: true }).click();
    await again.getByRole('heading', { name: 'Mes packs', level: 1 }).waitFor();
    await third.close();
    await page.getByRole('button', { name: 'Désactiver' }).click();
    await page.getByLabel('Ton mot de passe').fill('DeuxiemeMot1234');
    await page.getByRole('dialog').getByRole('button', { name: 'Désactiver' }).click();
    await page.getByRole('button', { name: 'Activer', exact: true }).waitFor();
    await context.close();
    await call('DELETE', `/api/users/${user.id ?? user.user?.id}`);
  });

  test('CONNECT sign-in, suite menu, then removed access', { skip: !CONNECT }, async () => {
    const context = await newContext();
    const page = await open(context, '/compte');
    assert.equal(await page.getByLabel('Mot de passe').count(), 0, 'aucun compte local');
    await page.getByRole('link', { name: 'Se connecter avec CONNECT.' }).click();
    await page.getByRole('link', { name: 'Béa Essai 2' }).click();
    await page.getByRole('heading', { name: 'Mon compte' }).waitFor();
    await page.getByText('se règlent dans CONNECT').waitFor();
    // SFTP : l'adresse mail sert d'identifiant
    const access = await page.evaluate(() => fetch('/api/account/sftp').then(response => response.json()));
    const { password } = await page.evaluate(() => fetch('/api/account/sftp/code', { method: 'POST' }).then(response => response.json()));
    assert.match(access.email, /@example\.test$/);
    await page.getByText(access.email).first().waitFor();
    const program = new ssh2.Client();
    await new Promise((resolve, reject) => program.on('ready', resolve).on('error', reject).connect({ host: access.host, port: access.port, username: access.email, password }));
    program.end();
    // Lanceur de la suite
    await page.getByRole('button', { name: /applications|suite|LAUNCH/i }).first().click();
    await page.getByText('ORGANIZE').first().waitFor();
    await shot('suite', page);
    await page.keyboard.press('Escape');
    // Accès retiré dans CONNECT : la session s'arrête ici aussi
    const connect = 'http://127.0.0.1:3950/test/';
    try {
      await fetch(`${connect}deny?person=2`);
      await page.waitForTimeout(3000);
      await page.reload();
      await page.waitForTimeout(500);
      await page.reload();
      await page.waitForURL(/\/login/);
    } finally { await fetch(`${connect}allow?person=2`); }
    await context.close();
  });

  test('a cut connection resumes the upload; an upload can be cancelled', { skip: CONNECT }, async () => {
    const pack = await newPack('Coupure');
    const page = await open(adminContext, `/packs/${pack.slug}`);
    const file = path.join(work, 'lourd.jar');
    fs.writeFileSync(file, Buffer.alloc(30 * 1024 * 1024, 3));
    let cuts = 0;
    await page.route(/\/uploads\/.*offset=8388608/, route => cuts++ < 2 ? route.abort('connectionreset') : route.continue());
    await choose(page, file);
    await page.getByText('Connexion coupée, nouvelle tentative…').waitFor();
    await row(page, 'lourd.jar').waitFor({ timeout: 20_000 });
    assert.equal(cuts, 3);
    const size = await page.evaluate(id => fetch(`/api/packs/${id}/files/content?path=lourd.jar`).then(response => response.blob()).then(blob => blob.size), pack.id);
    assert.equal(size, 30 * 1024 * 1024);
    await page.route(/\/uploads\//, async route => { await new Promise(resolve => setTimeout(resolve, 1500)); await route.continue().catch(() => {}); });
    const second = path.join(work, 'annule.jar');
    fs.writeFileSync(second, Buffer.alloc(20 * 1024 * 1024, 4));
    await choose(page, second);
    await page.getByRole('button', { name: 'Annuler les envois' }).click();
    await page.getByRole('region', { name: 'Envois' }).waitFor({ state: 'detached' });
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.reload();
    await row(page, 'lourd.jar').waitFor();
    assert.equal(await row(page, 'annule.jar').count(), 0);
    await page.close();
  });

  test('picture preview, unreadable file, someone else saving first', { skip: CONNECT }, async () => {
    const pack = await newPack('Apercu');
    const page = await open(adminContext, `/packs/${pack.slug}`);
    const put = (name, body) => adminContext.request.put(`${URL_}/api/packs/${pack.id}/files/content?path=${name}`, { data: body, headers: { origin: URL_, 'content-type': 'application/octet-stream' } });
    await put('icone.png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
    await put('latin.txt', Buffer.from([0xe9, 0x20, 0xe0]));
    await put('partage.cfg', Buffer.from('a=1\r\nb=2\r\n'));
    await row(page, 'icone.png').click();
    await page.getByRole('dialog').getByRole('img', { name: 'icone.png' }).waitFor();
    assert.equal(await page.getByRole('dialog').locator('img').evaluate(image => image.decode().then(() => image.naturalWidth)), 1);
    await page.keyboard.press('Escape');
    await row(page, 'latin.txt').click();
    await page.getByText('n’est pas en UTF-8').waitFor();
    await page.keyboard.press('Escape');
    await row(page, 'partage.cfg').click();
    await page.getByRole('dialog', { name: 'partage.cfg' }).locator('.cm-content').click();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.type('c=3');
    await put('partage.cfg', Buffer.from('autre\n'));
    await page.keyboard.press('ControlOrMeta+s');
    await page.getByRole('dialog', { name: 'Fichier modifié ailleurs' }).getByRole('button', { name: 'Remplacer par ma version' }).click();
    await page.getByRole('status').filter({ hasText: 'Fichier enregistré' }).waitFor();
    const text = await (await adminContext.request.get(`${URL_}/api/packs/${pack.id}/files/content?path=partage.cfg`)).text();
    assert.equal(text, 'a=1\r\nb=2\r\nc=3', 'fins de ligne Windows gardées');
    await page.close();
  });

  test('a pack of 7000 files stays fast', { skip: CONNECT }, async () => {
    const pack = await newPack('Enorme');
    for (let index = 0; index < 7000; index++) {
      const folder = path.join(work, 'enorme', index < 2500 ? 'config' : `kubejs/dossier-${index % 40}`);
      if (index < 41 || index >= 2500 && index < 2541) fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, `fichier-${index}.json`), `{"n":${index}}`);
    }
    execFileSync('zip', ['-qr0', '../enorme.zip', '.'], { cwd: path.join(work, 'enorme') });
    const page = await open(adminContext, `/packs/${pack.slug}`);
    await choose(page, path.join(work, 'enorme.zip'));
    await page.getByRole('button', { name: 'Décompresser ici' }).click();
    await row(page, 'config').waitFor({ timeout: 60_000 });
    let start = Date.now();
    await row(page, 'config').click();
    await row(page, 'fichier-0.json').waitFor();
    const opening = Date.now() - start;
    await page.keyboard.press('ControlOrMeta+a');
    await page.getByText('2500 choisis').waitFor();
    start = Date.now();
    await page.getByRole('toolbar').getByRole('button', { name: 'Supprimer' }).click();
    await page.getByText('Ce dossier est vide').waitFor();
    const deleting = Date.now() - start;
    await page.getByRole('button', { name: 'Annuler', exact: true }).click();
    await row(page, 'fichier-0.json').waitFor();
    await page.getByRole('button', { name: 'Publier', exact: true }).click();
    start = Date.now();
    await page.getByRole('dialog').getByRole('button', { name: 'Publier' }).click();
    await page.getByText('Version 1 en ligne,').waitFor({ timeout: 60_000 });
    console.log(`2500 lignes ouvertes en ${opening} ms, supprimées en ${deleting} ms ; 7000 fichiers publiés en ${Date.now() - start} ms`);
    assert.ok(opening < 3000 && deleting < 5000);
    await page.close();
  });

  test('wrong addresses and small mistakes are explained', { skip: CONNECT }, async () => {
    const page = await open(adminContext, '/packs/rien-du-tout');
    await page.getByText('Ce pack n’existe pas').waitFor();
    await page.goto(`${URL_}/nimporte`);
    await page.getByText('Cette page n’existe pas').waitFor();
    const pack = await newPack('Erreurs');
    await page.goto(`${URL_}/packs/${pack.slug}?dossier=absent`);
    await page.getByText('Ce dossier n’existe plus').waitFor({ timeout: 15_000 });
    await page.goto(`${URL_}/packs/${pack.slug}/reglages`);
    await page.getByLabel('Description').fill('à perdre');
    await page.getByRole('region', { name: 'Changements à enregistrer' }).getByRole('button', { name: 'Annuler' }).click();
    assert.equal(await page.getByLabel('Description').inputValue(), '');
    await page.getByRole('switch', { name: /Publier automatiquement/ }).click();
    await page.getByRole('region', { name: 'Changements à enregistrer' }).getByRole('button', { name: 'Enregistrer' }).click();
    await page.getByRole('status').filter({ hasText: 'Réglages enregistrés' }).waitFor();
    await page.close();
  });
});
