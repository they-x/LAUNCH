# API et SDK

Cookie de session `packpanel_session`, ou `Authorization: Bearer <sessionId>:<token>` (réponse de `POST /api/auth/login`). Les erreurs ont la forme `{ "error": "phrase", "code": "…" }`.

## Packs

`:id` est l’identifiant ou l’adresse du pack.

| Méthode | Route | Rôle |
| --- | --- | --- |
| GET, POST | `/api/packs` | Lister, créer |
| GET, PATCH, DELETE | `/api/packs/:id` | Lire, régler, supprimer (`confirm` : adresse du pack) |
| GET | `/api/packs/:id/changes` | Ce qui n’est pas publié |
| POST | `/api/packs/:id/publish`, `/discard` | Publier (`notes`), abandonner |
| GET | `/api/packs/:id/versions`, `/versions/:v/changes` | Versions |
| POST | `/api/packs/:id/versions/:v/restore`, `/versions/cleanup` | Revenir, faire le ménage |
| GET, POST | `/api/packs/:id/history`, `/history/:lot/undo` | Historique, annuler |
| GET | `/api/packs/:id/files?path=`, `/files/search?q=` | Lister, chercher |
| GET, PUT | `/api/packs/:id/files/content?path=` | Lire, écrire (`application/octet-stream`, `conflict=fail\|replace\|rename`) |
| POST | `/api/packs/:id/files/{folder,rename,move,delete,policy,extract,archive}` | Actions |
| GET, PUT, DELETE, POST | `/api/packs/:id/uploads/:uuid`, `/finish` | Envoi en morceaux, avec reprise (`offset`, `total`) |
| GET, PUT, PATCH, POST | `/api/packs/:id/launcher…` | Launcher, images, installeurs, partage |

Exemple, publier depuis un script :

```sh
curl -H "Authorization: Bearer $LAUNCH_TOKEN" -H 'Content-Type: application/octet-stream' \
  -T mod.jar "https://panel.example.com/api/packs/mon-pack/files/content?path=mods/mod.jar"
curl -H "Authorization: Bearer $LAUNCH_TOKEN" -H 'Content-Type: application/json' \
  -d '{"notes":"Nouveau mod"}' https://panel.example.com/api/packs/mon-pack/publish
```

## Official catalogs

| Route | Parameters |
| --- | --- |
| GET `/api/v2/catalog/minecraft` | `type=release`, `snapshot` or `all` |
| GET `/api/v2/catalog/loaders` | `minecraftVersion` (alias `mcVersion`) |
| GET `/api/v2/catalog/loader-versions` | `loader`, `minecraftVersion` |
| GET `/api/v2/catalog/requirements` | `minecraftVersion`, optional `loader` |
| POST `/api/v2/catalog/validate` | JSON: `minecraftVersion`, `loader`, optional `loaderVersion` |

Loader compatibility entries use `available`; Java responses use `requirements`. A validation response can return HTTP 200 with `valid: false` and `error`; check the result before creating an instance.

## Public distribution

The player launcher fetches `https://cdn.example.com/<slug>/packpanel.json`. This V2 manifest describes the game, loader, Java requirement, server settings, file policies and downloadable file hashes. Release file URLs refer to `/<slug>/releases/<release-id>/...` and remain immutable. Active pointers must bypass intermediary caches.

Legacy `index.php` and `index.json` distribution is retained. The runtime schemas and field definitions are maintained in [`packages/protocol/src/index.ts`](../packages/protocol/src/index.ts); see [architecture](ARCHITECTURE.md) for publication and [operations](OPERATIONS.md) for storage/configuration.

## SDK

The SDK is an internal workspace built from the repository root. `PackPanelApiClient` exposes `getHealth()`, `getInstanceManifest(idOrSlug)` and `getLauncherConfig(idOrSlug)`. The last two require an authenticated API token:

```ts
import { PackPanelApiClient } from '@packpanel/sdk';

const client = new PackPanelApiClient({
  baseUrl: 'https://panel.example.com',
  apiToken: process.env.PACKPANEL_TOKEN
});
const manifest = await client.getInstanceManifest('community-survival');
```

Use the public CDN manifest directly in a player application; do not embed administrator tokens in distributed launchers. `createLauncherEngine()` and `createOfflineProfile()` expose engine/offline helpers. Microsoft exports are a future integration scaffold; a completed Microsoft sign-in is not part of the validated release. Legacy template configuration fields do not imply separate news or multi-instance screens in the current launcher.
