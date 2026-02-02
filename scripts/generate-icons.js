/**
 * Script pour générer les icônes PWA à partir du SVG
 * 
 * Installation des dépendances requises:
 * npm install --save-dev sharp
 * 
 * Usage:
 * npm run generate-icons
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Vérifier si sharp est disponible
let sharp;
try {
  sharp = (await import('sharp')).default;
} catch (e) {
  console.error('❌ Erreur: sharp n\'est pas installé.');
  console.log('📦 Installez-le avec: npm install --save-dev sharp');
  console.log('\n💡 Alternative: Utilisez un outil en ligne comme:');
  console.log('   - https://realfavicongenerator.net/');
  console.log('   - https://www.pwabuilder.com/imageGenerator');
  console.log('   - https://favicon.io/');
  process.exit(1);
}

const svgPath = path.join(__dirname, '../public/icon.svg');
const logoPngPath = path.join(__dirname, '../src/assets/logo.png');
const publicDir = path.join(__dirname, '../public');

// Choisir la source (icon.svg en priorité)
let sourceBuffer;
if (fs.existsSync(svgPath)) {
  sourceBuffer = fs.readFileSync(svgPath);
} else if (fs.existsSync(logoPngPath)) {
  sourceBuffer = fs.readFileSync(logoPngPath);
} else {
  console.error(`❌ Source introuvable: ${logoPngPath} ou ${svgPath}`);
  process.exit(1);
}

// Générer les icônes
async function generateIcons() {
  console.log('🎨 Génération des icônes PWA...\n');

  const sizes = [
    { size: 192, filename: 'icon-192.png' },
    { size: 512, filename: 'icon-512.png' }
  ];

  for (const { size, filename } of sizes) {
    try {
      await sharp(sourceBuffer)
        .resize(size, size, {
          fit: 'contain',
          background: { r: 0, g: 0, b: 0, alpha: 0 } // Transparent
        })
        .png({ quality: 100 })
        .toFile(path.join(publicDir, filename));
      
      console.log(`✅ ${filename} (${size}x${size}) créé`);
    } catch (error) {
      console.error(`❌ Erreur lors de la création de ${filename}:`, error.message);
    }
  }

  console.log('\n✨ Icônes générées avec succès!');
  console.log('📝 N\'oubliez pas de copier ces fichiers dans le dossier build/ après compilation.');
}

generateIcons().catch(console.error);

