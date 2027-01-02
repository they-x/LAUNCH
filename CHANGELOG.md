# Changelog

## 3.6.0 — 2027-01-02

- The launcher can **get the game ready as soon as it opens**. It loads hidden, at a low priority, and **Play** only has to show it: 0.1 s instead of over a minute with a large pack.
- Only for packs that carry the Java argument `-Dpackpanel.standby.supported=true`, and whose game understands `show` and `stop` on its standard input. Other packs start as before.
- Windows only, with 16 GB of memory or more, enough of it free, and not on battery. Players can turn it off under **Settings → Memory**.
- The hidden game leaves before anything touches its files: an update, a repair, a setting, another player name. It also leaves after 15 minutes without use, when memory runs short, and when the launcher closes. If it fails, the click starts the game as usual.

## 3.5.1 — 2027-01-01

- Fixed: release notes over 2,000 characters made **every launcher refuse the pack** with `PACKPANEL_MANIFEST_UNAVAILABLE`. The panel accepted up to 5,000. It now stops at 2,000, and longer notes already saved are shortened at the end of a line, for launchers already installed too.
- The launcher shortens long notes itself instead of refusing the pack.
- Publishing now runs **the same check as the launcher** before anything reaches players. A version it would refuse is stopped with the reason, and players keep the previous one.

## 3.5.0 — 2026-12-31

- The panel now manages the **Discord bot of a pack**: its state, what it posts, its recent log and a restart button. It is under **Joueurs → Bot Discord**. The bot calls LAUNCH with its own key, its Discord token never leaves its side. See [Discord bot](docs/BOT.md).
- A linked bot posts the note of **every version published here**, however it was published. A rollback stays silent.
- `deploy.sh` restarts nginx instead of reloading it, a change in its settings files was ignored until the next restart.

## 3.4.3 — 2026-12-31

- Computers with **8 GB of RAM** now get 3.4 GB for a large pack instead of 3 GB. The amount was rounded down by steps of 512 MB, it is now 128 MB. Everyone who chose an amount keeps it.

## 3.4.2 — 2026-12-31

- The launcher now checks the **free space on the disk before downloading**. It says how much is missing instead of stopping halfway and leaving a broken pack. One gigabyte stays free for worlds and logs.

## 3.4.1 — 2026-12-30

- Large packs now get **more memory on computers that have it**: up to 6 GB instead of 4 GB for a pack that asks for 4 GB, from 16 GB of RAM. Measured on Goobert, the freezes caused by Java cleaning its memory are four times shorter. Small computers, light packs and players who chose an amount themselves keep what they had.

## 3.4.0 — 2026-12-30

- Added a **Map** page: the map Diorama draws while the player explores, readable with the game closed, with the player and their waypoints. It only appears for packs with Diorama. See [Integrations](docs/INTEGRATIONS.md#map).
- When the game crashes, the launcher now **explains why** in plain words, names the mod or the setting involved, offers the fix it can make itself, and says whether the report was sent. A separate crash mod is no longer needed.
- Chapters a player has not discovered stay out of the launcher. The panel filters them, every launcher version benefits.

## 3.3.1 — 2026-12-29

- Settings changed inside a mod now **stay** when the game starts again. The pack's version comes back only when a release changes that file.
- Kept files (**Gardé chez les joueurs**) now reach new players once. They used to be skipped, so a first installation missed them.

## 3.3.0 — 2026-12-29

- Rebuilt the launcher's **Settings**: a menu of subjects instead of one long list, one subject at a time, with the keys on two columns.
- Memory and arguments are saved as soon as they change.
- Fixed the gamepad on sliders, and the page shown when the memory amount is not valid.

## 3.2.0 — 2026-12-29

- Added **integrations**: a game server reports the progress of its players, and the launcher draws their quest book like the game does, without starting it. See [Integrations](docs/INTEGRATIONS.md).
- Quest steps can show a picture in the launcher.
- A new launcher version now **replaces every existing installer** by itself, on all packs and platforms. Shared installers stay shared, and the old file stays online until the new one is ready.
- Added **game settings to every pack**: quality, view distance, frame rate, volume, language and keys are in the launcher, with nothing to prepare.
- Added **pack settings**: players choose graphics, shaders, volume, language and keys in the launcher before playing, with an advice for their computer. The pack describes them in one file. See [Pack settings](docs/PACK-SETTINGS.md).
- **Mémoire recommandée** in the pack settings now reaches the launcher. Players who never changed their memory get that amount.
- The launcher warns players whose computer has too little memory for the pack, and lowers the amount to one that leaves room for the system. It also warns about a manual amount that is too high or too low.
- Fixed fractional memory amounts, which Java refused.
- Fixed launcher icons and installers for packs whose picture is under 3 pixels wide or high.

## 3.1.0 — 2026-12-27

- Gave every installer the look of its pack: icon, colors and images come from **Launcher → Apparence**. A pack without an icon gets one drawn from its logo or color.
- Replaced the Windows `.msi` with a setup window that adds desktop and Start menu shortcuts, opens the game and removes the older `.msi`. Game files stay in place.
- Dressed the macOS disk window and named the application after the pack.
- Added Linux integration: applications menu entry, window icon and a stable copy in `~/Applications`.
- Added Steam and Steam Deck support. On SteamOS the launcher joins the library with its cover, banner, hero, logo and icon. It opens full screen in Gaming Mode and follows a gamepad.
- Redesigned the launcher window.

## 3.0.0 — 2026-12-27

PackPanel is now **LAUNCH**, part of they-x.

- Rebuilt the French panel around a single page for each pack with file management, versions, launcher, players and settings. The player page and launcher support English and French.
- Added folder uploads, resumable transfers, conflict handling, clipboard actions, editing, image previews, ZIP extraction and undo history.
- Added SFTP with dedicated passwords and SSH keys. Browser and SFTP changes share one workspace.
- Added explicit publishing and optional automatic publication.
- Added CONNECT sign-in. Local accounts remain available when CONNECT is disabled.
- Kept existing distribution URLs, manifests and installed launchers. Pack management moved to `/api/packs`. See [API documentation](docs/API_SDK_REFERENCE.md).

## 2026-11-06

- Added a Windows x64 `.exe` installer with per-user installation, a Start menu shortcut and an uninstaller that keeps player data.
- Added a bilingual player download page on the public files origin, with explicit sharing and revocation per platform, resumable ZIP downloads and release notes.
- Moved launcher generation to a background worker and exposed build stages and errors in the panel.
- Added pack preparation, repair, optional files and persistent local diagnostics to the desktop launcher.
- Separated file drafts from published releases and added ZIP import to the instance file explorer.
- Scoped launcher project mutations to authorized operators and restricted automatic ZIP publication to publishers.
- Moved HTTPS browser sessions to HttpOnly cookies and extended installer checks to the public player portal.

## 2.0.0 — 2026-10-04

- Restored instance creation with official Fabric, Forge, NeoForge and Quilt compatibility/version resolution; corrected Java requirements and catalog response fields.
- Added a standalone launcher dedicated to one instance, with offline nickname/Play, RAM/JVM settings, game files/logs, a custom title bar and persistent French/English UI.
- Corrected ingestion jobs, legacy upload uniqueness migrations, upload integrity, publication of drafts, rollback/promotion and protected player-file synchronization.
- Repaired instance archive downloads, permissions and authenticated request handling.
- Completed English panel text for instances, files, publications, launcher configuration, tasks, dialogs and API messages; localized dates and sizes.
- Updated Docker builds, installation/deployment, backup/restore and public documentation.

Validated desktop scope: Windows x64, Minecraft 1.21.1, offline authentication. Real starts covered Vanilla, Fabric 0.19.5, Forge 52.1.0, NeoForge 21.1.255 and Quilt 0.24.0. Microsoft integration and Linux/macOS desktop validation remain future work.
