// LAUNCH used like a person would: real browser, real SFTP client, real files.
// PACKPANEL_E2E_URL, PACKPANEL_E2E_LOGIN, PACKPANEL_E2E_PASSWORD; SHOTS=<folder> keeps screenshots.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test as step } from 'node:test';
import { chromium } from 'playwright';
import ssh2 from 'ssh2';

const URL_ = process.env.PACKPANEL_E2E_URL ?? 'http://localhost:5190';
const LOGIN = process.env.PACKPANEL_E2E_LOGIN ?? 'admin';
const PASSWORD = process.env.PACKPANEL_E2E_PASSWORD;
const NAME = `Essai ${Date.now().toString(36)}`;
const SLUG = NAME.toLowerCase().replace(' ', '-');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'launch-e2e-'));
const errors = [];
let browser, context, page, sftpPassword;

const make = (name, content) => { const file = path.join(work, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content); return file; };
const shot = async (name, target = page) => { if (!process.env.SHOTS) return; await target.waitForTimeout(350); await target.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) }); };
const row = name => page.locator(`[role=row][data-path$="${name}"]`).first();
const dialog = title => page.getByRole('dialog', { name: title });
const toast = text => page.getByRole('status').filter({ hasText: text }).first().waitFor();
const menu = async (name, item) => { await row(name).click({ button: 'right' }); await page.getByRole('menuitem', { name: item }).first().click(); };
const section = async name => { await page.goto(`${URL_}/packs/${SLUG}/${name}`); await page.getByRole('heading', { name: NAME, level: 1 }).waitFor(); };
const choose = async (files, click) => { const [chooser] = await Promise.all([page.waitForEvent('filechooser'), click()]); await chooser.setFiles(files); };

// Each step continues the previous one: after a failure, the rest would only wait for nothing.
let broken = false;
const test = (name, run) => step(name, async t => {
  if (broken) return t.skip();
  try { await run(t); } catch (error) { broken = true; await shot('echec'); console.log(errors.join('\n')); throw error; }
});

before(async () => {
  browser = await chromium.launch({ executablePath: process.env.PACKPANEL_E2E_BROWSER || undefined });
  context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && !/status of (401|403|404|409|400|415)|favicon/.test(message.text())) errors.push(message.text()); });
});
after(async () => { await browser?.close(); fs.rmSync(work, { recursive: true, force: true }); });

test('sign in with the local account', async () => {
  await page.goto(`${URL_}/packs/x`);
  await page.waitForURL(/\/login\?next=/);
  await shot('login');
  await page.getByLabel('Nom d’utilisateur').fill(LOGIN);
  await page.getByLabel('Mot de passe').fill('mauvais-mot-de-passe');
  await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
  await page.getByRole('alert').waitFor();
  await page.getByLabel('Mot de passe').fill(PASSWORD);
  await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
  await page.getByText('Ce pack n’existe pas').waitFor();
});

test('create a pack', async () => {
  await page.goto(URL_);
  await page.getByRole('heading', { name: 'Mes packs', level: 1 }).waitFor();
  await page.locator('main').getByRole('button', { name: 'Nouveau pack' }).click();
  const box = dialog('Nouveau pack');
  await box.getByLabel('Nom').fill(NAME);
  await box.getByText(SLUG).waitFor();
  await box.getByLabel('Minecraft', { exact: true }).selectOption('1.21.1');
  await box.getByLabel('Loader de mods').selectOption('neoforge');
  await box.getByLabel('Version de NeoForge').locator('option', { hasText: 'Conseillée' }).waitFor({ state: 'attached' });
  await shot('nouveau-pack');
  await box.getByRole('button', { name: 'Créer le pack' }).click();
  await page.waitForURL(`**/packs/${SLUG}/fichiers`);
  await page.getByText('Dépose ici tes mods').waitFor();
  await page.getByText('Pas encore en ligne').waitFor();
  await shot('pack-vide');
});

test('send files, several at once, with a large one', async () => {
  const small = make('un.txt', 'premier\n');
  const big = make('gros.jar', Buffer.alloc(20 * 1024 * 1024, 7));
  await choose([small, big], () => page.getByRole('button', { name: 'Choisir des fichiers' }).click());
  await row('un.txt').waitFor();
  await row('gros.jar').waitFor();
  await page.getByText('2 fichiers envoyés').waitFor();
  await page.getByRole('region', { name: 'Envois' }).getByRole('button', { name: 'Fermer' }).click();
});

test('drop a folder with sub-folders', async () => {
  const data = await page.evaluateHandle(() => {
    // Un vrai dépôt de dossier ne se simule pas : on imite ce que le navigateur donne
    const file = (name, full, text) => ({ isFile: true, isDirectory: false, name, fullPath: full, file: done => done(new File([text], name)) });
    const folder = (name, full, children) => ({ isFile: false, isDirectory: true, name, fullPath: full, createReader: () => { let left = [children, []]; return { readEntries: done => done(left.shift() ?? []) }; } });
    return folder('config', '/config', [file('a.json', '/config/a.json', '{"a": 1}'), folder('profond', '/config/profond', [file('é à.toml', '/config/profond/é à.toml', 'x = 1\n')]), folder('vide', '/config/vide', [])]);
  });
  await page.evaluate(entry => {
    const event = new DragEvent('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: { items: [{ kind: 'file', webkitGetAsEntry: () => entry }], files: [], types: ['Files'], getData: () => '' } });
    document.querySelector('section[aria-label=Fichiers]').dispatchEvent(event);
  }, data);
  await row('config').waitFor();
  await row('config').click();
  await row('config/vide').waitFor();
  await row('config/profond').click();
  await row('é à.toml').waitFor();
  await page.getByRole('navigation', { name: 'Dossier' }).getByRole('link', { name: 'Racine' }).click();
  await row('un.txt').waitFor();
});

test('open a ZIP in place', async () => {
  make('zip/mods/alpha.jar', 'alpha');
  make('zip/mods/beta.jar', 'beta');
  execFileSync('zip', ['-qr', '../pack.zip', '.'], { cwd: path.join(work, 'zip') });
  await choose(path.join(work, 'pack.zip'), () => page.getByRole('button', { name: 'Envoyer des fichiers' }).click());
  await dialog('Archive ZIP').getByRole('button', { name: 'Décompresser ici' }).click();
  await row('mods').waitFor();
  await shot('fichiers');
});

test('conflicts: keep both, then replace', async () => {
  const again = make('un.txt', 'deuxième\n');
  await choose(again, () => page.getByRole('button', { name: 'Envoyer des fichiers' }).click());
  await shot('conflit');
  await dialog('Déjà présent').getByRole('button', { name: 'Garder les deux' }).click();
  await page.locator('[role=row][data-path^="un ("]').waitFor();
  await choose(again, () => page.getByRole('button', { name: 'Envoyer des fichiers' }).click());
  await dialog('Déjà présent').getByRole('button', { name: 'Remplacer' }).click();
  await page.getByText('1 fichier envoyé').waitFor();
});

test('edit a file and save it with the keyboard', async () => {
  await row('un.txt').click();
  const box = dialog('un.txt');
  await box.getByText('deuxième').waitFor();
  await box.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type('ligne ajoutée');
  await shot('editeur');
  await page.keyboard.press('ControlOrMeta+s');
  await toast('Fichier enregistré');
  await page.keyboard.type(' et encore');
  await page.keyboard.press('Escape');
  await dialog('Garder tes changements ?').getByRole('button', { name: 'Ne pas enregistrer' }).click();
  await box.waitFor({ state: 'detached' });
  await row('un.txt').click();
  await dialog('un.txt').getByText('ligne ajoutée').waitFor();
  assert.equal(await dialog('un.txt').getByText('et encore').count(), 0);
  await dialog('un.txt').getByRole('button', { name: 'Fermer' }).click();
});

test('create, rename, copy, move, delete, undo', async () => {
  await page.getByRole('button', { name: 'Ajouter' }).click();
  await page.getByRole('menuitem', { name: 'Nouveau dossier…' }).click();
  await dialog('Nouveau dossier').getByLabel('Nom').fill('scripts');
  await page.keyboard.press('Enter');
  await row('scripts').waitFor();
  await page.getByRole('button', { name: 'Ajouter' }).click();
  await page.getByRole('menuitem', { name: 'Nouveau fichier…' }).click();
  await dialog('Nouveau fichier').getByLabel('Nom').fill('notes.md');
  await page.keyboard.press('Enter');
  await dialog('notes.md').getByRole('button', { name: 'Fermer' }).click();
  await menu('notes.md', 'Renommer…');
  await dialog('Renommer').getByLabel('Nouveau nom').fill('lisez-moi.md');
  await page.keyboard.press('Enter');
  await row('lisez-moi.md').waitFor();
  // Copier-coller au clavier
  await row('lisez-moi.md').getByRole('checkbox').click();
  await page.keyboard.press('ControlOrMeta+c');
  await row('scripts').click();
  await page.getByText('Ce dossier est vide').waitFor();
  await page.keyboard.press('ControlOrMeta+v');
  await row('scripts/lisez-moi.md').waitFor();
  await page.keyboard.press('Backspace');
  await row('un.txt').waitFor();
  // Déplacer par glisser-déposer
  await row('lisez-moi.md').dragTo(row('config'));
  await row('lisez-moi.md').waitFor({ state: 'detached' });
  await page.keyboard.press('ControlOrMeta+z');
  await row('lisez-moi.md').waitFor();
  // Déplacer par la fenêtre
  await menu('lisez-moi.md', 'Déplacer vers…');
  await dialog('Déplacer vers').getByRole('option', { name: 'mods' }).click();
  await shot('deplacer');
  await dialog('Déplacer vers').getByRole('button', { name: 'Déplacer ici' }).click();
  await row('lisez-moi.md').waitFor({ state: 'detached' });
  // Plusieurs fichiers supprimés puis récupérés
  await row('un.txt').getByRole('checkbox').click();
  await page.locator('[role=row][data-path^="un ("]').getByRole('checkbox').click();
  await shot('selection');
  await page.getByRole('toolbar').getByRole('button', { name: 'Supprimer' }).click();
  await row('un.txt').waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Annuler', exact: true }).last().click();
  await row('un.txt').waitFor();
});

test('download a file and a folder', async () => {
  await row('un.txt').click({ button: 'right' });
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Télécharger' }).click()]);
  assert.match(fs.readFileSync(await file.path(), 'utf8'), /ligne ajoutée/);
  await row('config').click({ button: 'right' });
  const [zip] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Télécharger' }).click()]);
  assert.equal(zip.suggestedFilename(), 'config.zip');
  assert.match(execFileSync('unzip', ['-l', await zip.path()], { encoding: 'utf8' }), /config\/a\.json/);
});

test('search in the pack, then everywhere', async () => {
  await page.getByLabel('Chercher un fichier').fill('beta');
  await row('mods/beta.jar').waitFor();
  await page.keyboard.press('Escape');
  await row('un.txt').waitFor();
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('alpha');
  await page.getByRole('option', { name: /alpha\.jar/ }).first().waitFor();
  await shot('recherche');
  await page.getByRole('option', { name: /alpha\.jar/ }).first().click();
  await page.waitForURL(/dossier=mods/);
  await page.locator('[data-path="mods/alpha.jar"][aria-selected=true]').waitFor();
});

test('mark a mod as optional and a folder as kept', async () => {
  await menu('beta.jar', 'Pour les joueurs');
  await page.getByRole('menuitemcheckbox', { name: 'Facultatif, coché au départ' }).or(page.getByRole('menuitem', { name: 'Facultatif, coché au départ' })).first().click();
  await row('beta.jar').getByText('Facultatif').waitFor();
});

test('publish, then change, then publish again', async () => {
  await section('fichiers');
  await page.getByRole('button', { name: 'Publier', exact: true }).click();
  const box = dialog('Mettre en ligne');
  await box.getByLabel('Nouveautés pour les joueurs').fill('Première version');
  await shot('publier');
  await box.getByRole('button', { name: 'Publier' }).click();
  await page.getByText('Version 1 en ligne,').waitFor();
  await page.getByText('Tout est publié').waitFor();
  await row('un.txt').click();
  await dialog('un.txt').locator('.cm-content').click();
  await page.keyboard.type('modif ');
  await dialog('un.txt').getByRole('button', { name: 'Enregistrer' }).click();
  await toast('Fichier enregistré');
  await dialog('un.txt').getByRole('button', { name: 'Fermer' }).click();
  await row('un.txt').getByText('Modifié').waitFor();
  await menu('gros.jar', 'Supprimer');
  await page.getByText('Supprimé', { exact: true }).waitFor();
  await page.getByText('2 changements à publier').waitFor();
  await shot('changements');
  await page.getByRole('button', { name: 'Remettre gros.jar' }).click();
  await row('gros.jar').waitFor();
  await page.getByRole('button', { name: 'Publier', exact: true }).click();
  await dialog('Publier les changements').getByRole('button', { name: 'Publier' }).click();
  await page.getByText('Version 2 en ligne,').waitFor();
});

test('versions: details, notes, pin, go back', async () => {
  await section('versions');
  await page.getByRole('button', { name: 'Actions pour la version 1' }).click();
  await page.getByRole('menuitem', { name: 'Épingler' }).click();
  await page.getByText('Épinglée').waitFor();
  await page.getByRole('button', { name: /^2/ }).click();
  await page.getByText('Par rapport à la version 1').waitFor();
  await shot('versions');
  await page.getByRole('button', { name: 'Actions pour la version 1' }).click();
  await page.getByRole('menuitem', { name: 'Modifier les nouveautés…' }).click();
  await dialog('Nouveautés de la version 1').getByLabel('Texte montré aux joueurs').fill('Texte corrigé');
  await dialog('Nouveautés de la version 1').getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByText('Texte corrigé').waitFor();
  await page.getByRole('button', { name: 'Actions pour la version 1' }).click();
  await page.getByRole('menuitem', { name: 'Remettre en ligne…' }).click();
  await dialog('Revenir à la version 1').getByRole('button', { name: 'Remettre en ligne' }).click();
  await page.getByText('Version 1 en ligne,').waitFor();
  await page.getByRole('button', { name: 'Actions pour la version 2' }).click();
  await page.getByRole('menuitem', { name: 'Supprimer…' }).click();
  await dialog('Supprimer la version 2').getByRole('button', { name: 'Supprimer' }).click();
  await page.getByRole('button', { name: 'Actions pour la version 2' }).waitFor({ state: 'detached' });
});

test('settings are saved and published', async () => {
  await section('reglages');
  await page.getByLabel('Description').fill('Un pack pour les essais.');
  await page.getByLabel('Mémoire recommandée (Go)').fill('6');
  await page.getByLabel('Adresse', { exact: true }).fill('play.example.com');
  await page.getByLabel('Java', { exact: true }).selectOption('21');
  await page.getByRole('switch', { name: /Effacer les vieilles versions/ }).click();
  await page.getByLabel('Versions à garder').fill('7');
  await shot('reglages');
  await page.getByRole('region', { name: 'Changements à enregistrer' }).getByRole('button', { name: 'Enregistrer' }).click();
  await toast('Réglages enregistrés');
  await page.reload();
  assert.equal(await page.getByLabel('Description').inputValue(), 'Un pack pour les essais.');
  assert.equal(await page.getByLabel('Versions à garder').inputValue(), '7');
  assert.match(await page.getByLabel('Options de Java').inputValue(), /-Xmx6G/);
  await page.getByRole('button', { name: 'Tester le serveur' }).click();
  await page.getByText(/ne répond pas|n’existe pas|En ligne \(|réseau privé/).first().waitFor({ timeout: 15_000 });
});

test('players: protected files and clean-up', async () => {
  await section('joueurs');
  await page.getByText('beta.jar').first().waitFor();
  await page.getByRole('combobox', { name: 'Fichier ou dossier à garder' }).fill('config/a.json');
  await page.keyboard.press('Enter');
  await shot('joueurs');
  await page.getByRole('region', { name: 'Changements à enregistrer' }).getByRole('button', { name: 'Enregistrer' }).click();
  await toast('Enregistré');
  await page.reload();
  await page.getByText('config/a.json').first().waitFor();
});

test('launcher: turn on, look, colour, image, player page', async () => {
  await section('launcher');
  await page.getByRole('button', { name: 'Activer' }).click();
  await page.getByText('Page des joueurs').first().waitFor();
  await page.getByLabel('Nom du launcher').fill('Launcher d’essai');
  await page.getByLabel('Code de la couleur').fill('#3355ff');
  await page.getByRole('region', { name: 'Changements à enregistrer' }).getByRole('button', { name: 'Enregistrer' }).click();
  await toast('Apparence enregistrée');
  const png = make('logo.png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
  await choose(png, () => page.getByRole('button', { name: 'Choisir : logo' }).click());
  await page.getByRole('button', { name: 'Retirer : logo' }).waitFor();
  await shot('launcher');
  const player = await context.newPage();
  await player.goto(await page.getByRole('link', { name: 'Ouvrir la page des joueurs' }).getAttribute('href'));
  await player.getByText(/Ce téléchargement est fermé|Aucun installeur/).first().waitFor();
  await shot('page-joueurs', player);
  await player.close();
});

test('integrations: a server reports progress, only the right launcher reads it', async () => {
  await section('joueurs');
  await page.getByRole('button', { name: 'Ajouter', exact: true }).last().click();
  await dialog('Ajouter une intégration').getByRole('textbox').fill('quests');
  await dialog('Ajouter une intégration').getByRole('button', { name: 'Ajouter' }).click();
  const shown = dialog('Clé de l’intégration');
  await shown.waitFor();
  await shot('integration-cle');
  const [url, token] = await shown.locator('[title]').evaluateAll(nodes => nodes.map(node => node.title).filter(Boolean));
  await shown.getByRole('button', { name: 'C’est copié' }).click();
  const put = (what, body, key = token) => fetch(`${url}/${what}`, { method: 'PUT', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/octet-stream' }, body });
  const send = (what, body, key) => put(what, JSON.stringify(body), key).then(response => response.status);
  const sha = content => createHash('sha256').update(content).digest('hex');
  const read = async secret => (await (await fetch(url.replace(/\/quests$/, ''), { headers: secret ? { authorization: `Bearer ${secret}` } : {} })).json()).integrations;
  const spot = { text: [], size: 1, shape: 'gear', tasks: [] };
  const content = JSON.stringify({ protocol: 1, steps: [{ id: 'q1', title: 'Punch a tree', x: 0, y: 0, needs: [], ...spot }, { id: 'q2', title: 'Secret door', x: 2, y: 0, needs: ['q1'], secret: true, ...spot }, { id: 'q3', title: 'After it', x: 4, y: 0, needs: ['q2'], ...spot }] });
  const picture = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const catalog = { protocol: 1, title: { en: 'Quests', fr: 'Quêtes' }, icons: { part: sha(picture), size: 64, columns: 1 }, groups: [{ id: 'A1', title: '§6First steps', total: 4, icon: 0, page: sha(content) }] };
  const secret = randomBytes(32).toString('base64url'), other = randomBytes(32).toString('base64url');
  const player = { player: 'p1', name: 'Alex', readers: [sha(secret)], done: { A1: 2 }, next: [{ title: 'Mine iron', group: 'A1' }], steps: { done: ['q1'], started: [], open: ['q2'], locked: [] } };
  assert.equal(await send('catalog', catalog, other), 401);
  assert.deepEqual(await read(secret), []);
  assert.equal(await send('catalog', { ...catalog, protocol: 9 }), 400);
  assert.equal((await put(`parts/${sha(content)}`, content)).status, 409);
  const missing = async () => (await (await put('catalog', JSON.stringify(catalog))).json()).missing;
  assert.deepEqual(await missing(), [sha(picture), sha(content)]);
  assert.equal((await put(`parts/${sha(content)}`, picture)).status, 400);
  assert.equal((await put(`parts/${sha(content)}`, content, other)).status, 401);
  assert.equal((await put(`parts/${sha(content)}`, content)).status, 204);
  assert.equal((await put(`parts/${sha(picture)}`, picture)).status, 204);
  assert.deepEqual(await missing(), []);
  const image = await fetch(`${url}/parts/${sha(picture)}`);
  assert.equal(image.headers.get('content-type'), 'image/png');
  assert.match(image.headers.get('cache-control'), /immutable/);
  assert.ok(Buffer.from(await image.arrayBuffer()).equals(picture));
  const map = async secret => (await (await fetch(`${url}/parts/${sha(content)}`, { headers: { authorization: `Bearer ${secret}` } })).json()).steps.map(step => [step.id, step.needs.join()]);
  assert.deepEqual(await map(secret), [['q1', ''], ['q3', '']]);
  assert.equal(await send('players', { protocol: 1, players: [player] }), 200);
  const [mine] = await read(secret);
  assert.deepEqual(await map(secret), [['q1', ''], ['q2', 'q1'], ['q3', 'q2']]);
  assert.deepEqual(await map(other), [['q1', ''], ['q3', '']]);
  assert.equal(mine.key, 'quests');
  assert.deepEqual(mine.catalog, catalog);
  assert.deepEqual(mine.players.map(one => [one.name, one.done.A1, one.next[0].title]), [['Alex', 2, 'Mine iron']]);
  for (const stranger of [other, player.readers[0].slice(0, 43), '']) assert.deepEqual((await read(stranger))[0].players, []);
  await page.reload();
  await page.getByText('1 joueur suivi').waitFor();
  await shot('integrations');
  assert.equal(await send('players', { protocol: 1, players: [{ ...player, readers: [] }] }), 200);
  assert.deepEqual((await read(secret))[0].players, []);
  await page.getByRole('button', { name: 'Changer la clé : quests' }).click();
  await dialog('Changer la clé').getByRole('button', { name: 'Changer la clé' }).click();
  await shown.getByRole('button', { name: 'C’est copié' }).click();
  assert.equal(await send('catalog', catalog), 401);
  await page.getByRole('button', { name: 'Retirer : quests' }).click();
  await dialog('Retirer quests').getByRole('button', { name: 'Retirer' }).click();
  await page.getByText('Aucune pour l’instant.').waitFor();
  assert.deepEqual(await read(secret), []);
});

test('SFTP: create the password and work with a real client', async () => {
  await page.goto(`${URL_}/compte`);
  const button = page.getByRole('button', { name: /^(Créer un mot de passe|Remplacer)$/ });
  await button.click();
  const replace = dialog('Nouveau mot de passe SFTP');
  await Promise.race([dialog('Ton mot de passe SFTP').waitFor(), replace.waitFor()]);
  if (await replace.count()) await replace.getByRole('button', { name: 'Remplacer' }).click();
  sftpPassword = await dialog('Ton mot de passe SFTP').locator('.select-all').innerText();
  await dialog('Ton mot de passe SFTP').getByRole('button', { name: 'C’est noté' }).click();
  await page.waitForTimeout(300);
  await shot('compte');
  const access = await page.evaluate(() => fetch('/api/account/sftp').then(response => response.json()));
  const connection = new ssh2.Client();
  await new Promise((resolve, reject) => connection.on('ready', resolve).on('error', reject).connect({ host: access.host, port: access.port, username: access.username, password: sftpPassword }));
  const sftp = await new Promise((resolve, reject) => connection.sftp((error, client) => error ? reject(error) : resolve(client)));
  const run = (name, ...args) => new Promise((resolve, reject) => sftp[name](...args, (error, value) => error ? reject(error) : resolve(value)));
  await section('fichiers');
  await row('un.txt').waitFor();
  await run('writeFile', `/${SLUG}/par-sftp.txt`, 'envoyé en SFTP');
  // La page ouverte se met à jour seule
  await row('par-sftp.txt').waitFor();
  assert.ok((await run('readdir', `/${SLUG}`)).some(item => item.filename === 'un.txt'));
  await run('rename', `/${SLUG}/par-sftp.txt`, `/${SLUG}/mods/deplace.txt`);
  await row('par-sftp.txt').waitFor({ state: 'detached' });
  connection.end();
  await page.getByRole('button', { name: 'Accès SFTP' }).last().click();
  const box = dialog('Accès SFTP');
  await box.getByText(`/${SLUG}`).waitFor();
  // Mot de passe à usage unique : il ouvre une fois, puis plus rien depuis un autre programme
  await box.getByRole('button', { name: 'Créer un mot de passe à usage unique' }).click();
  await box.getByText('Sert une seule fois').waitFor();
  const once = await box.locator('.select-all').last().innerText();
  await shot('sftp');
  const quick = new ssh2.Client();
  await new Promise((resolve, reject) => quick.on('ready', resolve).on('error', reject).connect({ host: access.host, port: access.port, username: access.username, password: once }));
  quick.end();
  // Le bouton ouvre le logiciel SFTP avec un accès tout neuf
  const [answer] = await Promise.all([page.waitForResponse(/\/api\/account\/sftp\/code$/), box.getByRole('button', { name: /^Se connecter avec/ }).click()]);
  assert.equal(answer.status(), 200);
  await toast(/s’ouvre/);
  await box.getByRole('button', { name: 'Fermer' }).click();
  await page.getByRole('button', { name: 'Historique' }).click();
  await dialog('Historique des fichiers').getByText('a changé par SFTP').first().waitFor();
  await shot('historique');
  await dialog('Historique des fichiers').getByRole('button', { name: 'Fermer' }).click();
});

test('discard every unpublished change', async () => {
  await page.getByRole('button', { name: /changements? à publier/ }).click();
  await dialog('Publier les changements').getByRole('button', { name: 'Tout abandonner' }).click();
  await dialog('Tout abandonner').getByRole('button', { name: 'Abandonner les changements' }).click();
  await page.getByText('Tout est publié').waitFor();
});

test('duplicate the pack', async () => {
  await page.getByRole('button', { name: 'Actions du pack' }).click();
  await page.getByRole('menuitem', { name: 'Dupliquer…' }).click();
  await dialog('Nouveau pack').getByRole('button', { name: 'Créer le pack' }).click();
  await page.waitForURL(`**/packs/${SLUG}-copie/fichiers`);
  await row('un.txt').waitFor();
  await remove(`${SLUG}-copie`);
});

test('team: add, change, limit and delete an account', async () => {
  const user = `test-${Date.now().toString(36)}`;
  await page.goto(`${URL_}/equipe`);
  await page.locator('main').getByRole('button', { name: 'Ajouter' }).click();
  const box = dialog('Ajouter un compte local');
  await box.getByLabel('Nom d’utilisateur').fill(user);
  await box.getByLabel('Mot de passe').fill('MotDePasse123');
  await box.getByRole('button', { name: 'Ajouter' }).click();
  await page.getByRole('button', { name: `Actions pour ${user}` }).click();
  await page.getByRole('menuitem', { name: 'Packs et droits…' }).click();
  await dialog(`Packs de ${user}`).getByLabel(`Droits sur ${NAME}`).selectOption('write');
  await shot('droits');
  await dialog(`Packs de ${user}`).getByRole('button', { name: 'Enregistrer' }).click();
  await toast('Droits enregistrés');
  await shot('equipe');
  // Cette personne voit le pack, le modifie, ne le publie pas
  const other = await browser.newContext({ locale: 'fr-FR' });
  const theirs = await other.newPage();
  await theirs.goto(`${URL_}/login`);
  await theirs.getByText('Se connecter').first().waitFor();
  await theirs.getByLabel('Nom d’utilisateur').fill(user);
  await theirs.getByLabel('Mot de passe').fill('MotDePasse123');
  await theirs.getByRole('button', { name: 'Se connecter', exact: true }).click();
  await theirs.locator('main').getByRole('link', { name: new RegExp(NAME) }).click();
  await theirs.getByRole('button', { name: 'Ajouter' }).waitFor();
  assert.equal(await theirs.getByRole('button', { name: 'Publier', exact: true }).count(), 0);
  await theirs.goto(`${URL_}/systeme`);
  await theirs.getByText('réservée à l’administration').waitFor();
  await other.close();
  await page.getByRole('button', { name: `Actions pour ${user}` }).click();
  await page.getByRole('menuitem', { name: 'Supprimer…' }).click();
  await dialog(`Supprimer ${user}`).getByRole('button', { name: 'Supprimer' }).click();
  await page.getByRole('button', { name: `Actions pour ${user}` }).waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Journal' }).click();
  await page.getByText('a publié').first().waitFor();
  await shot('journal');
});

test('my packs and everyone’s packs are apart', async () => {
  const menu = page.getByRole('navigation').first();
  await page.goto(URL_);
  await page.getByRole('heading', { name: 'Mes packs', level: 1 }).waitFor();
  await page.locator('main').getByRole('link', { name: new RegExp(NAME) }).waitFor();
  // Le pack passe à quelqu'un d'autre : il quitte « Mes packs », pas « Tous les packs »
  const person = `proprio-${Date.now().toString(36)}`;
  const { user } = await page.evaluate(username => fetch('/api/users', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password: 'MotDePasse123', role: 'operator' }) }).then(response => response.json()), person);
  await section('reglages');
  await page.getByRole('combobox', { name: 'Propriétaire' }).selectOption({ label: person });
  await toast('Propriétaire changé');
  await shot('proprietaire');
  await menu.getByRole('link', { name: NAME }).waitFor();
  await page.goto(URL_);
  await page.getByRole('heading', { name: 'Mes packs', level: 1 }).waitFor();
  await page.waitForTimeout(500);
  assert.equal(await page.getByRole('link', { name: new RegExp(NAME) }).count(), 0);
  await page.getByRole('link', { name: 'Tous les packs' }).first().click();
  await page.getByRole('heading', { name: 'Tous les packs', level: 1 }).waitFor();
  await page.locator('main').getByRole('link', { name: new RegExp(`${NAME}.*${person}`, 's') }).waitFor();
  await shot('tous-les-packs');
  await page.evaluate(id => fetch(`/api/users/${id}`, { method: 'DELETE' }), user.id);
});

test('system page', async () => {
  await page.goto(`${URL_}/systeme`);
  await page.getByText('Les tâches de fond tournent').waitFor();
  await shot('systeme');
  await page.getByRole('button', { name: 'Faire de la place' }).click();
  await dialog('Faire de la place').getByRole('button', { name: 'Nettoyer' }).click();
  await toast('Nettoyage lancé');
});

test('phone and tablet: nothing overflows', async () => {
  for (const [name, width, height] of [['telephone', 390, 844], ['tablette', 1024, 768]]) {
    await page.setViewportSize({ width, height });
    for (const url of ['/', `/packs/${SLUG}/fichiers`, `/packs/${SLUG}/versions`, `/packs/${SLUG}/launcher`, `/packs/${SLUG}/joueurs`, `/packs/${SLUG}/reglages`, '/compte', '/equipe', '/systeme']) {
      await page.goto(URL_ + url);
      await page.locator('main h1').waitFor();
      await page.waitForTimeout(350);
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(wide <= 0, `${url} dépasse de ${wide}px à ${width}px`);
      await shot(`${name}${url.replaceAll('/', '-').replace(SLUG, 'pack')}`);
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
});

async function remove(slug) {
  await page.getByRole('button', { name: 'Actions du pack' }).click();
  await page.getByRole('menuitem', { name: 'Supprimer…' }).click();
  await dialog('Supprimer le pack').getByRole('textbox').fill(slug);
  await dialog('Supprimer le pack').getByRole('button', { name: 'Supprimer pour toujours' }).click();
  await page.getByRole('heading', { name: 'Mes packs', level: 1 }).waitFor();
}
test('delete the pack', async () => {
  await section('fichiers');
  await remove(SLUG);
  assert.equal(await page.locator('main').getByText(NAME, { exact: true }).count(), 0);
});

test('sign out', async () => {
  await page.locator('nav, aside').getByRole('button', { name: new RegExp(LOGIN, 'i') }).last().click();
  await page.getByRole('button', { name: /Se déconnecter/ }).click();
  await page.waitForURL(/\/login/);
  assert.deepEqual(errors, []);
});
