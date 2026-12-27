# LAUNCH

Packs Minecraft et launchers, dans la suite they-x (DISTRACT., CONNECT., ORGANIZE.). Ancien nom : PackPanel.

- **Fichiers** : un vrai gestionnaire (glisser-déposer, dossiers, ZIP, éditeur, corbeille annulable) et un accès SFTP sur les mêmes fichiers.
- **Publier** : les joueurs ne voient rien avant. Chaque publication est une version, on revient en arrière en un clic.
- **Launcher** : une application Windows, Mac et Linux aux couleurs du pack, qui se met à jour seule.
- **Équipe** : comptes CONNECT ou locaux, droits par pack, journal.

Vanilla, Fabric, Forge, NeoForge et Quilt. Compatible MineLaunched.

[Guide](docs/USER_GUIDE.md) · [Exploitation](docs/OPERATIONS.md) · [Architecture](docs/ARCHITECTURE.md) · [Sécurité](docs/SECURITY.md) · [API](docs/API_SDK_REFERENCE.md) · [Proxy](docs/ZORAXY_CLOUDFLARE.md) · [Changements](CHANGELOG.md)

## Installer

Un serveur Linux avec Docker, Docker Compose, Bash, OpenSSL et curl. Depuis une copie du dépôt :

```sh
sudo env ADMIN_FQDN=panel.example.com FILES_FQDN=cdn.example.com bash install.sh
```

Le mot de passe du premier compte s’affiche une fois. Ports : **8080** panneau, **8081** fichiers des joueurs, **2222** SFTP. Données : `/srv/packpanel`.

Mettre à jour : `git pull --ff-only && sudo bash scripts/deploy.sh`.

## Connexion avec CONNECT

Dans CONNECT, crée le client `launch` avec l’adresse de retour `https://<panneau>/api/auth/callback`, puis remplis dans `.env` : `PANEL_URL`, `CONNECT_URL`, `CONNECT_CLIENT_SECRET`. Il n’y a alors plus de comptes locaux. En secours, si CONNECT est en panne : vide `CONNECT_URL` dans `.env` et relance l’API, la connexion par mot de passe revient.

## Développer

Node.js 24, tout depuis la racine :

```sh
npm ci
npm run build
npm test
```

Interface seule, reliée à une API lancée à part : `LAUNCH_API=http://127.0.0.1:3000 npm run dev -w frontend`.

Tests sur une installation **jetable** (ils créent et suppriment des packs et des comptes) :

```sh
# API et SFTP
PACKPANEL_TEST_URL=http://localhost:8080 PACKPANEL_TEST_LOGIN=admin PACKPANEL_TEST_PASSWORD=… PACKPANEL_TEST_SFTP=localhost:2222 npm test -w backend -- tests/integration
# Parcours complet au navigateur
npx playwright install chromium
PACKPANEL_E2E_URL=http://localhost:8080 PACKPANEL_E2E_PASSWORD=… node --test tests/e2e/launch.test.mjs
```

`frontend/src/socle` est une copie du socle de la suite : on le change dans le dépôt CONNECT, puis on le recopie avec `node socle/sync.mjs <LAUNCH>/frontend`.

Les noms techniques `packpanel` (manifeste `packpanel.json`, conteneurs, base, cookie, variables) restent : les launchers déjà installés en dépendent.
