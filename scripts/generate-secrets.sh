#!/bin/bash
# Script de generation automatique des cles secretes
# Genere JWT_SECRET et ENCRYPTION_KEY

echo "========================================"
echo "Generation des cles secretes"
echo "========================================"
echo ""

# Generer JWT_SECRET (48 bytes = 64 caracteres Base64)
JWT_SECRET=$(openssl rand -base64 48)
echo "JWT_SECRET=$JWT_SECRET"

echo ""

# Generer ENCRYPTION_KEY (32 bytes = 64 caracteres Base64)
ENCRYPTION_KEY=$(openssl rand -base64 32)
echo "ENCRYPTION_KEY=$ENCRYPTION_KEY"

echo ""
echo "========================================"
echo "Instructions:"
echo "  1. Copiez ces valeurs dans votre fichier .env"
echo "  2. Ne partagez JAMAIS ces cles"
echo "  3. Ne commitez JAMAIS ces cles dans Git"
echo "========================================"

