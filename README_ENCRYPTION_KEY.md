# 🔐 Configuration de la Clé de Chiffrement

## ⚠️ IMPORTANT

La clé de chiffrement doit être **FIXE** et **identique** entre toutes les requêtes. Si la clé change, les messages existants ne pourront plus être déchiffrés.

## Générer une Clé Sécurisée

### Sur Linux/Mac
```bash
openssl rand -hex 32
```

### Sur Windows (PowerShell)
```powershell
-join ((1..32 | ForEach-Object { '{0:X2}' -f (Get-Random -Minimum 0 -Maximum 256) }))
```

### Sur Windows (CMD)
```cmd
powershell -Command "-join ((1..32 | ForEach-Object { '{0:X2}' -f (Get-Random -Minimum 0 -Maximum 256) }))"
```

## Configuration

### Option 1 : Variable d'Environnement (Recommandé)
```bash
# Dans .env ou votre fichier d'environnement
ENCRYPTION_KEY=votre_cle_hex_64_caracteres_ici
```

### Option 2 : Fichier de Configuration
```php
// Dans backend/config/config.php
'encryption' => [
    'key' => 'votre_cle_hex_64_caracteres_ici'
],
```

## Vérification

Pour vérifier que votre clé est correctement configurée, exécutez :
```bash
php backend/tests/MessageEncryptionTest.php
```

Si tous les tests passent, votre clé est correctement configurée.

## Migration des Messages Existants

Si vous changez la clé de chiffrement, vous devrez migrer les messages existants :

1. **Option A : Garder l'Ancienne Clé**
   - Ne changez pas la clé
   - Les messages existants continueront de fonctionner

2. **Option B : Migrer les Messages**
   - Créer un script de migration qui :
     1. Déchiffre tous les messages avec l'ancienne clé
     2. Rechiffre avec la nouvelle clé
   - ⚠️ Cette opération peut prendre du temps sur une grande base de données

## Sécurité

- ✅ Ne commitez JAMAIS la clé dans le dépôt Git
- ✅ Utilisez des variables d'environnement
- ✅ Utilisez une clé différente pour chaque environnement (dev, staging, prod)
- ✅ Stockez la clé de production dans un gestionnaire de secrets sécurisé

