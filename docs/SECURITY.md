# Sécurité

- **Comptes** : avec CONNECT, aucun compte local (connexion, création et changement de mot de passe sont refusés par le serveur). Sans CONNECT : mots de passe Argon2id, double vérification, sessions en cookie HttpOnly dont seule l’empreinte est en base. Changer de mot de passe déconnecte les autres appareils.
- **CONNECT** : OpenID Connect avec PKCE, `state` et `nonce`. LAUNCH vérifie régulièrement que le compte a toujours accès ; sinon ses sessions et son SFTP s’arrêtent.
- **Droits** : toute l’équipe voit les packs. Changer et publier se donnent pack par pack. Tout est vérifié par le serveur, en web comme en SFTP.
- **SFTP** : mot de passe à usage unique (10 minutes, puis réservé au logiciel et à l’adresse qui l’ont utilisé), mot de passe permanent à part, ou clé SSH. Pas de shell, pas de tunnel, uniquement les fichiers des packs. Les essais ratés sont limités.
- **Requêtes** : une modification venue d’une autre origine est refusée.
- **Fichiers** : chemins normalisés, pas de sortie du pack ; archives limitées en nombre et en taille ; les images SVG sont servies dans un bac à sable.
- **Entrée publique (8081)** : versions publiées, page des joueurs et leurs téléchargements. Jamais l’API du panneau.
- **Launcher** : isolation de contexte et bac à sable Electron, téléchargements vérifiés, mises à jour signées.

Ne jamais mettre dans le dépôt : `.env`, `.packpanel-signing/`, sauvegardes, journaux de joueurs. Signaler une faille : [SECURITY.md](../SECURITY.md).
