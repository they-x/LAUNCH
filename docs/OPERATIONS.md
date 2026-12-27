# Exploitation

Depuis le dossier du dépôt, sur le serveur :

```sh
docker compose ps
docker compose logs --tail 100 api worker nginx
bash scripts/smoke-test.sh 127.0.0.1 8080 8081
```

## Mettre à jour

`bash scripts/deploy.sh` construit les images, sauvegarde, arrête les écritures, migre la base, redémarre et vérifie. Garder les images précédentes pour revenir en arrière.

Il prépare aussi le flux signé de mise à jour des launchers. `.packpanel-signing/launcher.pem` doit survivre à tout : sans cette clé, les launchers installés refusent les mises à jour.

## Première mise à jour depuis PackPanel 2

La migration crée l’espace de travail de chaque pack à partir de sa version en ligne et des brouillons. Rien n’est retiré des versions publiées, les adresses des joueurs ne changent pas. Une sauvegarde complète avant est obligatoire : l’ancienne application ne relit pas la nouvelle base.

## SFTP

L’API écoute le port 2222. Publier ce port dans le pare-feu. `SFTP_PUBLIC_HOST` est le nom montré aux gens ; il se change aussi dans *Système*. La clé du serveur est dans `DATA_DIR` et fait partie des sauvegardes. `SFTP_PORT=0` coupe le service.

Un proxy web ne transporte pas le SFTP : le nom doit pointer sur la machine elle-même.

## Sauvegarder et restaurer

```sh
bash scripts/backup.sh
bash scripts/restore.sh /srv/packpanel/backups/packpanel_backup_DATE.tar.gz
```

L’archive contient la base, les fichiers, les installeurs, le flux et la clé de signature, les adresses et `.env`. Elle est donc secrète. Le script n’efface jamais les anciennes : prévoir une rétention et une copie ailleurs.

Restaurer remplace la base et demande confirmation (`--yes` sans personne devant). Choisir d’abord la version du code et des images qui va avec la sauvegarde.

## Copier les données

Les versions publiées sont des liens physiques vers les fichiers uniques. Copier `DATA_DIR` avec `rsync -aH`, sinon la taille se multiplie.

## Place disque

*Système* montre l’espace. « Faire de la place » efface les vieilles versions des packs qui le demandent et les fichiers sans usage ; le même nettoyage passe seul chaque jour.
