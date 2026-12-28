# Integrations

An integration lets a game server tell the launcher how each player is doing. The first use is quest progress: chapters, what to do next and the latest achievements. Players see it without starting the game, and while the pack downloads.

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
- The catalog is public. Do not put spoilers in it.
- A server must accept a hash only from the player it belongs to.

## Endpoints

All addresses start with `https://<files domain>/player-services/<instance id>/integrations`. The panel shows the full address of each integration.

| Request | Authorization | Body or answer |
| --- | --- | --- |
| `PUT /<name>/catalog` | `Bearer <integration key>` | Catalog. Answers `204`. |
| `PUT /<name>/players` | `Bearer <integration key>` | Report, 1 to 50 players. Answers `{ "accepted": 1 }`. |
| `GET /` | `Bearer <launcher secret>`, optional | Catalogs, with this launcher's players. |

`400` names the wrong field, `401` means the key is wrong or was replaced, `429` asks to slow down.

### Catalog

```json
{
  "protocol": 1,
  "title": { "en": "Quests", "fr": "Quêtes" },
  "groups": [{ "id": "A1", "title": "First steps", "section": "Main story", "total": 12 }]
}
```

Any title is one text, or one per language with its two-letter code. `section` is optional and gathers groups under a heading. Up to 500 groups.

### Report

```json
{
  "protocol": 1,
  "players": [{
    "player": "ec68ecdc-1148-3d6a-8fc7-04eb76cd5749",
    "name": "Alex",
    "readers": ["<SHA-256 from the launcher>"],
    "done": { "A1": 4 },
    "next": [{ "title": "Mine some iron", "group": "A1" }],
    "recent": [{ "title": "Punch a tree", "group": "A1", "at": "2026-12-28T12:00:00Z" }]
  }]
}
```

Each report replaces the player's previous one. Send only players whose progress changed, about every 30 seconds, and once when they leave. An empty `readers` list erases the player. `next` and `recent` hold up to 12 steps each.

## Limits and storage

A pack has up to 20 integrations. Each keeps its 5,000 most recently updated players. Progress left unchanged for 180 days is removed by the regular clean-up. Removing an integration erases everything it received.
