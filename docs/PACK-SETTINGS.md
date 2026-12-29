# Pack settings in the launcher

Every pack gets Minecraft's own settings in the launcher: quality, view distance, frame rate, full screen, volume, language, interface size and main keys. There is nothing to prepare. They appear once the game has written `options.txt`, or right after the installation when the pack brings `config/defaultoptions/options.txt`, `configureddefaults/options.txt` or `config/yosbr/options.txt`. A setting this version of the game writes differently is left out.

A pack can replace them with its own choice. It can let players change a few game settings before playing: graphics, view distance, volume, language, keys. The pack describes them in one file, the launcher draws them in **Settings** and writes the game's own files. When that file is missing or not valid, players keep the settings above.

## The file

`launcher-settings.json`, at the root of the instance. Up to 512 KB.

```json
{
  "protocol": 1,
  "start": {
    "options.txt": { "from": "config/defaultoptions/options.txt" },
    "config/mypack.properties": { "text": "help=ask\n" }
  },
  "sections": [{
    "id": "graphics", "title": { "en": "Graphics", "fr": "Graphismes" },
    "settings": [
      {
        "id": "quality", "title": "Quality", "text": "Sets everything at once.", "type": "choice", "default": "ask",
        "read": { "file": "config/mypack.properties", "key": "quality", "prefix": "set:" },
        "write": [{ "file": "config/mypack.properties", "key": "quality", "value": "set:{value}" }],
        "choices": [
          { "value": "low", "title": "Low", "write": [{ "file": "options.txt", "key": "renderDistance", "value": "8" }] },
          { "value": "high", "title": "High", "text": "Gaming PC", "image": "config/mypack/high.jpg" }
        ],
        "advice": [{ "value": "low", "memoryBelowMb": 12288 }, { "value": "high" }]
      },
      { "id": "volume", "title": "Volume", "type": "range", "min": 0, "max": 1, "step": 0.05, "unit": "%", "default": "1.0", "read": { "file": "options.txt", "key": "soundCategory_master" } },
      { "id": "forward", "title": "Walk forward", "type": "key", "default": "key.keyboard.w", "read": { "file": "options.txt", "key": "key_key.forward" } }
    ]
  }]
}
```

A text is a string, or one string per language. The launcher falls back to English.

| Field | Meaning |
| --- | --- |
| `start` | What a file begins with when the game has never written it. `from` copies another file of the pack, `text` gives the content. |
| `read` | Where the current value is. `prefix` is removed when present. |
| `write` | What to change, one line each. `{value}` is the new value. Without `write`, the line that is read. |
| `choices[].write` | More lines for this choice only. |
| `choices[].image` | PNG, JPEG or WebP of the pack, up to 1 MB. |
| `labels` | Words shown for some values of a range, such as `"260": "No limit"`. |
| `advice` | First rule that fits this computer wins: `memoryBelowMb`, `memoryFromMb`, `threadsAtMost`, `threadsFrom`, `cards` (parts of the graphics card's name). The card's name stays on the computer. |

A setting of type `skin` takes a nickname or an https link. `image` is the current skin, a PNG the game saves, and `link` opens a website in the browser. The game applies the wish once the player is in, so it is the server that knows who is asking, and then clears it.

Two file formats are understood: `key:value` in `.txt` files, as in `options.txt`, and `key=value` in `.properties` files. Every other line is kept as it is.

A choice between `true` and `false` becomes a switch. When the setting still has its default value, that value is not one of the choices and an advice fits, the home screen offers it once.

## Settings that are not one line

Let the game do the work: write a wish such as `quality=set:high`, apply it at startup, then replace it with what is really in place. The last choice wins, in the launcher or in the game.

## What the launcher takes care of

- **Game open.** Nothing can be changed, since the game would write its own values when it closes.
- **Never launched.** The files start from `start`.
- **Pack not installed.** The settings appear once the pack is there.
- **Damaged file.** The player is told and can replace it. The old one is kept with `.damaged-` in its name.
- **Safety.** Paths stay inside the instance, links are refused, and only offered values can be written.

Do not list these files as normal files of the release, or each update would put the pack's values back. `options.txt` is already protected; protect the others.
