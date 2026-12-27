# Architecture

Monorepo Node.js 24. API Fastify 5, interface React sur le socle de la suite, PostgreSQL 16, nginx avec deux entrées séparées.

```mermaid
flowchart LR
  Equipe[Équipe] --> Proxy[Proxy HTTPS]
  Joueurs[Launchers] --> Proxy
  Proxy --> Panneau[nginx 8080 : panneau et API]
  Proxy --> Fichiers[nginx 8081 : fichiers publics]
  Client[Client SFTP] --> API
  Panneau --> API[API et serveur SFTP]
  API --> DB[(PostgreSQL)]
  API --> Objets[(Fichiers uniques)]
  Taches[Tâches de fond] --> DB
  Taches --> Objets
  API --> Versions[(Versions publiées)]
  Fichiers --> Versions
  API -. connexion .-> CONNECT
```

## Un pack

Un pack a un **espace de travail** (`workspace_files`) : une ligne par fichier ou dossier, le contenu dans un magasin de fichiers uniques nommés par leur SHA-256. Le gestionnaire de fichiers et le SFTP écrivent tous deux par `backend/src/packs/workspace.ts`, sous un verrou par pack. Chaque action est notée dans `workspace_changes` : c’est l’historique et l’annulation.

**Publier** fige l’espace de travail et les réglages du jeu dans une version immuable, crée les liens physiques sous `storage/endpoints/<pack>/releases/`, puis bascule les manifestes `index.php`, `index.json` et `packpanel.json`. Revenir en arrière rebascule les manifestes et remet l’espace de travail dans cet état.

## Pages ouvertes

L’API envoie les changements (`/api/events`) par PostgreSQL `NOTIFY` : un envoi SFTP ou l’action de quelqu’un d’autre apparaît sans recharger.

## Launcher

Chaque installeur contient Electron, le moteur et la configuration d’un pack. Le moteur installe Java, vérifie les téléchargements, synchronise le pack et garde les fichiers personnels. Les mises à jour de l’application passent par un flux signé Ed25519.

| Dossier | Rôle |
| --- | --- |
| `backend/src/packs` | Espace de travail, publication, archives |
| `backend/src/sftp` | Serveur SFTP |
| `backend/src/auth` | Sessions, CONNECT |
| `backend/src/build` | Installeurs |
| `frontend/src/features` | Pages |
| `frontend/src/socle` | Copie du socle de la suite |
| `packages/protocol`, `engine`, `launcher` | Manifestes, moteur, application des joueurs |
| `packages/sdk` | Aides pour un launcher maison |
