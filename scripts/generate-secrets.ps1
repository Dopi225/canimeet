# Script de generation automatique des cles secretes
# Genere JWT_SECRET et ENCRYPTION_KEY

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Generation des cles secretes" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Generer JWT_SECRET (48 bytes = 64 caracteres Base64)
$jwtSecret = [Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Minimum 0 -Maximum 256 }))
Write-Host "JWT_SECRET=" -ForegroundColor Yellow -NoNewline
Write-Host $jwtSecret -ForegroundColor Green

Write-Host ""

# Generer ENCRYPTION_KEY (32 bytes = 64 caracteres Base64)
$encryptionKey = [Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Minimum 0 -Maximum 256 }))
Write-Host "ENCRYPTION_KEY=" -ForegroundColor Yellow -NoNewline
Write-Host $encryptionKey -ForegroundColor Green

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Instructions:" -ForegroundColor Yellow
Write-Host "  1. Copiez ces valeurs dans votre fichier .env" -ForegroundColor White
Write-Host "  2. Ne partagez JAMAIS ces cles" -ForegroundColor White
Write-Host "  3. Ne commitez JAMAIS ces cles dans Git" -ForegroundColor White
Write-Host "========================================" -ForegroundColor Cyan

