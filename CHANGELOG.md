# Changelog

## 3.0.0 — 2026-12-27

PackPanel devient **LAUNCH** et rejoint la suite they-x.

- Interface entièrement refaite sur le socle de la suite : un pack = une page (Fichiers, Versions, Launcher, Joueurs, Réglages), recherche partout, clic droit partout, utilisable au téléphone. Le panneau est en français ; la page des joueurs et le launcher restent bilingues.
- Nouveau gestionnaire de fichiers : dossiers déposés, reprise des envois, conflits, copier-coller, éditeur, images, ZIP, historique avec annulation.
- Accès SFTP avec mot de passe séparé ou clé SSH, sur les mêmes fichiers.
- Un seul espace de travail par pack : rien ne part chez les joueurs avant « Publier », sauf publication automatique choisie.
- Connexion avec CONNECT, comptes locaux gardés en secours.
- Les adresses, manifestes et launchers existants ne changent pas. Les anciennes routes d’administration (`/api/endpoints`, `/api/v2/instances`…) sont remplacées par `/api/packs`.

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

Validated desktop scope: Windows x64, Minecraft 1.21.1, offline authentication. Real starts covered Vanilla, Fabric 0.19.5, Forge 52.1.0, NeoForge 21.1.255 and Quilt 0.24.0. Microsoft integration and Linux/macOS desktop validation remain future work. See [test details](docs/TEST_REPORT.md).
