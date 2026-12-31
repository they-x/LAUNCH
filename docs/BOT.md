# Discord bot

A pack can have a Discord bot, run next to its game server. The panel shows how it is, what it posts, its recent log, and restarts it. The first one is the bot of Goobert.

The bot calls LAUNCH, never the other way round: it needs no open port. LAUNCH **never receives its Discord token**, and this key gives access to nothing else than the addresses below.

## Set it up

1. In the panel, open the pack, then **Joueurs → Bot Discord → Relier**.
2. Copy the address and the key, and give both to the bot. The key is shown once. **Changer la clé** replaces it.

Everyone in the team sees the state. Changing a setting, restarting and reading the log need the right to modify the pack. Each action goes to the activity log.

## The exchange

The bot sends its state every 15 seconds. After one minute of silence, the panel shows it as offline.

`POST https://<files domain>/player-services/<instance id>/bot`, with `Authorization: Bearer <bot key>`:

```json
{
  "name": "Goobert", "startedAt": 1798708574448, "connected": true,
  "gameOnline": true, "players": 4, "missing": [], "log": ["…"]
}
```

`startedAt` is in milliseconds. `missing` names the Discord channels the bot cannot find. `log` holds up to 100 lines of 400 characters. Keep keys and tokens out of it.

```json
{
  "settings": { "chat": true, "news": true, "chronicle": true, "gazette": true, "photos": true },
  "restart": "2026-12-31T10:00:00.000Z",
  "release": { "version": 34, "notes": "…", "pack": "Goobert: The Survival" }
}
```

- `settings`: what the team left on. Reports and alerts to the staff have no switch, a bot always sends them.
- `restart`: the last restart asked for, or `null`. The bot stops when this date is later than its own start, and whatever runs it starts it again (`--restart unless-stopped` with Docker). A bot that is stopped or stuck cannot be started from here.
- `release`: the version online and its note, or `null`. The bot posts a version once, and only when its number is higher than the last one posted, so a rollback stays silent.

`400` names the wrong field. `401` means the key is wrong or was replaced.
