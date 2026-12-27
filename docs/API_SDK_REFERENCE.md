# API and SDK

The panel accepts a `packpanel_session` cookie or `Authorization: Bearer <sessionId>:<token>`. For local sign-in, `POST /api/auth/login` can return the combined value as `token` unless `cookieOnly` is set. Keep it on your server. Errors include an `error` message and may include a `code`.

## Pack routes

Use the pack ID or slug as `:id`. Paths below are relative to `/api/packs/:id`, except for the first row.

| Method | Path | Purpose |
| --- | --- | --- |
| GET, POST | `/api/packs` | List or create packs |
| GET, PATCH, DELETE | Pack root | Read, update or delete. Deletion requires the slug in `confirm`. |
| GET | `/changes` | Review unpublished changes |
| POST | `/publish`, `/discard` | Publish with optional `notes` or discard drafts |
| GET | `/versions`, `/versions/:v/changes` | List releases and inspect a diff |
| POST | `/versions/:v/restore`, `/versions/cleanup` | Restore a release or clean up versions |
| GET, POST | `/history` (GET), `/history/:batch/undo` (POST) | View history or undo an operation |
| GET | `/files?path=`, `/files/search?q=` | Browse or search |
| GET, PUT | `/files/content?path=` | Read or upload bytes. Conflicts can fail, replace or rename. |
| POST | `/files/{folder,rename,move,delete,policy,extract,archive}` | Manage files |
| GET, PUT, DELETE | `/uploads/:uuid` | Check, append or cancel a resumable upload |
| POST | `/uploads/:uuid/finish` | Finalize an upload |
| Various | [Launcher routes](../backend/src/api/packs/launcher.ts) | Branding, installers and sharing |

For example, set `LAUNCH_TOKEN` securely and use a disposable pack with auto-publish off. Review the diff before running the final command, which publishes all pending changes.

```sh
pack=https://panel.example.com/api/packs/northstar
curl -fsS -H "Authorization: Bearer $LAUNCH_TOKEN" -H 'Content-Type: application/octet-stream' \
  -T mod.jar "$pack/files/content?path=mods/mod.jar"
curl -fsS -H "Authorization: Bearer $LAUNCH_TOKEN" "$pack/changes"
curl -fsS -H "Authorization: Bearer $LAUNCH_TOKEN" -H 'Content-Type: application/json' \
  -d '{"notes":"Update the community mod"}' "$pack/publish"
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
