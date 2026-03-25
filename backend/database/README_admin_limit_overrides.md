# Table admin_limit_overrides

- **admin_limit_overrides.sql** : création avec clé étrangère vers `users(id)`. À utiliser si votre table `users` a `id` en `INT UNSIGNED` (schéma standard inwoof/tindog).
- **admin_limit_overrides_no_fk.sql** : création sans clé étrangère. À utiliser si l’exécution du script avec FK échoue avec une erreur du type :
  - `Field type or character set for column 'user_id' does not match referenced column 'id'`
  - `Cannot find an index in the referenced table...`

Cela arrive si la base (ex. mattingmatch) a une table `users` créée avec `id` en `INT` (signed) ou autre type. Exécuter alors le script `admin_limit_overrides_no_fk.sql` dans phpMyAdmin ou en ligne de commande. L’application fonctionne sans la FK ; l’intégrité reste assurée côté code.
