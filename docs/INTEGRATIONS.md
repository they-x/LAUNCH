# Integrations

An integration lets a game server tell the launcher how each player is doing. The first use is quest progress: the launcher draws the quest book like the game does, with its chapters, icons, links and colours. Players see it without starting the game, and while the pack downloads.

Protocol version: **1**. The schemas are in [`packages/protocol/src/integrations.ts`](../packages/protocol/src/integrations.ts).

## Set it up

1. In the panel, open the pack, then **Joueurs → Intégrations → Ajouter**. Pick a name such as `quests`.
2. Copy the address and the key. The key is shown once. **Changer la clé** replaces it.
3. Give both to the game server.

The **Progression** tab appears in the launcher once the server has sent its catalog.

## Who can read what

The launcher creates a random secret of 32 bytes for each pack and keeps it on the computer. It gives Java only the SHA-256 of that secret:

```text
-Dlaunch.reader=<64 hexadecimal characters>
```

A mod on the client passes this hash to the game server after the player joins. The server stores it with the player and sends it along with the progress. The launcher then reads with the secret itself. The panel hashes it and returns only the matching players.

- There is no account to create and no code to copy.
- The hash alone does not give access to anything.
- The icons and the groups not marked `secret` are public. A `secret` group leaves the panel only for players whose report names it in `groups`, or who finished a step in it.
- Steps marked `secret` leave the panel only for players whose report names them. Lines leading to them are hidden too.
- A server must accept a hash only from the player it belongs to.

## Endpoints

All addresses start with `https://<files domain>/player-services/<instance id>/integrations`. The panel shows the full address of each integration.

| Request | Authorization | Body or answer |
| --- | --- | --- |
| `PUT /<name>/catalog` | `Bearer <integration key>` | Catalog. Answers `{ "missing": ["<SHA-256>"] }`, the parts to send. |
| `PUT /<name>/parts/<SHA-256>` | `Bearer <integration key>` | One part named by the catalog. Answers `204`. |
| `PUT /<name>/players` | `Bearer <integration key>` | Report, 1 to 50 players. Answers `{ "accepted": 1 }`. |
| `GET /` | `Bearer <launcher secret>`, optional | Catalogs, with this launcher's players. |
| `GET /<name>/parts/<SHA-256>` | `Bearer <launcher secret>`, optional | One part. A page comes without undiscovered secret steps. |

`400` names the wrong field or a content that does not match its SHA-256. `401` means the key is wrong or was replaced. `409` asks for the catalog first. `429` asks to slow down.

### Catalog

```json
{
  "protocol": 1,
  "title": { "en": "Quests", "fr": "Quêtes" },
  "icons": { "part": "<SHA-256>", "size": 64, "columns": 32 },
  "pictures": ["<SHA-256>"],
  "groups": [{ "id": "A1", "title": "§6First steps", "section": "Main story", "total": 12, "icon": 0, "page": "<SHA-256>", "secret": true }]
}
```

Any title is one text, or one per language with its two-letter code. Texts may hold Minecraft codes such as `§a`, `§l` and `§r`, and `§#rrggbb` for any colour. `section` is optional and gathers groups under a heading. Up to 500 groups.

Without `page`, the launcher shows the group as a card with its count.

### Parts

A part is a file named after the SHA-256 of its exact content, up to 8 MB. Send only those listed in `missing`. Parts no longer named by the catalog are removed.

- **Icons**: one PNG or WebP picture holding every icon in squares of `size` pixels, `columns` per line. Everywhere else, `icon` is a position in it, from 0, line by line.
- **Pictures**: PNG or WebP, up to 4,000, for steps that need an illustration. `picture` in a step names one of them. Everyone can load them, like the icons.
- **Page**: the map of a group.

```json
{
  "protocol": 1,
  "steps": [{
    "id": "q2", "title": "Mine some iron", "subtitle": "Underground", "text": ["Look for §7grey§r stone."],
    "x": 2, "y": 0, "size": 1, "shape": "gear", "icon": 4, "picture": "<SHA-256>",
    "tasks": [{ "title": "Raw Iron", "icon": 5 }],
    "needs": ["q1"], "secret": true
  }]
}
```

`x` and `y` are the centre of the step, one unit apart for neighbours of size 1. Shapes: `circle`, `square`, `rsquare`, `diamond`, `hexagon`, `pentagon`, `octagon`, `gear`, `heart`, `none`. A step is linked to those it needs in the same page, unless `unlinked` is true. Up to 1,000 steps for each page.

### Report

```json
{
  "protocol": 1,
  "players": [{
    "player": "ec68ecdc-1148-3d6a-8fc7-04eb76cd5749",
    "name": "Alex",
    "readers": ["<SHA-256 from the launcher>"],
    "done": { "A1": 4 }, "groups": ["A1", "B2"],
    "next": [{ "id": "q2", "title": "Mine some iron", "group": "A1", "icon": 4 }],
    "recent": [{ "id": "q1", "title": "Punch a tree", "group": "A1", "at": "2026-12-28T12:00:00Z" }],
    "steps": { "done": ["q1"], "started": [], "open": ["q2"], "locked": ["q7"] }
  }]
}
```

Each report replaces the player's previous one. Send only players whose progress changed, about every 30 seconds, and once when they leave. An empty `readers` list erases the player. `next` and `recent` hold up to 12 steps each. In `steps`, a step appears once at most. The others are locked, or unknown to the player when they are secret. Keep each report under 360 KB, with fewer players if needed.

## Limits and storage

A pack has up to 20 integrations. Each keeps its 5,000 most recently updated players. Progress left unchanged for 180 days is removed by the regular clean-up. Removing an integration erases everything it received.

## Map

The **Map** page reads the tiles that the Diorama mod keeps in the game folder, `diorama/<world>/dim-<dimension>/surface-<pitch>/<u>_<v>.omt`. The page shows the world played last. Nothing leaves the computer.

A mod can place the player and their waypoints by writing `launch/place.json` in the game folder. The player's dimension is shown first, and marks belong to that dimension.

```json
{ "dimension": "minecraft:overworld", "x": 768, "y": 75, "z": 0,
  "marks": [{ "name": "Home", "color": "#50c8ff", "x": 808, "y": 76, "z": 40 }] }
```

Without this file, the map opens in the middle of the explored area.
