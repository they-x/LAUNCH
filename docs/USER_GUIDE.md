# Pack operator’s guide

The panel uses French labels. **Mes packs** lists packs you own or can edit. **Tous les packs** shows the team’s collection. An administrator can transfer ownership in **Réglages** (settings).

## Start a pack

Choose **Nouveau pack** on the home page or use the plus button. Select Minecraft and a loader. Start empty, import a ZIP or copy an existing pack. Choose the address carefully because the slug is permanent.

## Edit one shared workspace

| In the panel | What to do |
| --- | --- |
| **Fichiers** | Drag files or entire folders onto the list or into a subfolder. Interrupted large uploads can resume. |
| **Décompresser ici** | Extract an uploaded ZIP in the current folder. Check the top-level folder before publishing. |
| **Accès SFTP** → **Se connecter** | Open a registered SFTP client. Alternatively enter the displayed login and temporary password manually within ten minutes. Configure a separate permanent password or SSH public key in **Mon compte**. |
| **Historique** | Review file operations and undo a change. Reloading the page won’t discard the history. |

Right-click for open, rename, copy, move, download, extract and delete. Standard copy, cut, paste, select-all and undo shortcuts work alongside F2 and Delete. Changes made over SFTP appear in the panel.

## Choose a file policy

- **Nouveau** and **Modifié** mark new and changed files in the workspace.
- **Facultatif** lets players choose a mod. You set the initial selection.
- **Gardé chez les joueurs** gives the file once to new players, then never touches their copy. Useful for personal options and worlds.
- Settings under `config`, `defaultconfigs` and `local` keep what players change. The pack’s version returns only when you publish a new one for that file.
- **Privé** keeps the file out of player distribution. Keep credentials outside pack storage.
- **Dossiers nettoyés** removes extra files added by players in selected directories. Test against a disposable profile.

## Publish or undo

With automatic publishing off, choose **Publier** to review changes, write release notes and publish. **Tout abandonner** discards unpublished work. **Versions** shows past releases and lets you inspect, pin, restore or delete them. A restore also resets the workspace. Save any draft edits you need first.

Automatic publishing is optional in **Réglages**. It normally runs about 20 seconds after the last upload. Keep it off while assembling a release across several uploads.

## Share a launcher

Enable **Launcher**, customize the name, color, images and links, then build and share an installer per target platform. Test the player page in both languages and launch twice, once after an update. Set **Mémoire recommandée** in **Réglages** to choose how much memory the game gets, 4 GB if left empty. It ships with the next release. When a computer has too little memory, the launcher warns the player and lowers the amount, keeping room for the system. Players can set their own amount in the launcher. MineLaunched applies the recommended amount as is.

A large pack can be loaded before the player presses Play. Add `-Dpackpanel.standby.supported=true` to the pack's Java arguments once its game knows how to wait: started with `-Dpackpanel.standby=true`, it must keep its window hidden, write `packpanel.standby.listening` to its log once it reads its standard input, show itself and write `packpanel.standby.shown` when it receives the line `show`, and quit when it receives `stop` or when its input closes.

Installers take the pack's icon, colors and images. Prepare a new installer after changing them. Launchers that are already installed pick up the new icon on their next start.

When LAUNCH itself is updated with a new launcher, it prepares every existing installer again and replaces it, on all packs. Shared installers stay shared. The old one stays available until the new one is ready, and is then deleted.

| System | What players get |
| --- | --- |
| Windows | A setup window, a desktop shortcut they can decline, a Start menu shortcut and an uninstaller that keeps game files. |
| macOS | A disk with the application to drag into Applications. |
| Linux | An AppImage that adds itself to the applications menu. |
| Steam Deck | The same AppImage. Opened once in Desktop Mode, it joins the Steam library with its pictures. Players can remove it under **Settings → In Steam**. |

Installers have no paid code-signing certificate. Windows SmartScreen and macOS Gatekeeper warn on first opening, and the player page explains what to click.

**Journaux de jeu** holds crash logs submitted by players for 30 days. Treat them as private.

## Team roles

| Label | Access |
| --- | --- |
| Lecture | View and download packs. |
| Édition | Create packs. Edit and publish where granted. |
| Administration | Manage packs, the team and system settings. |

With CONNECT, a new regular account appears after the first sign-in with read access. Grant administration through the LAUNCH app role in CONNECT.
